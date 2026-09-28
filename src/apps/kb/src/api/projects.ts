// Projects (tables projects / project_members / project_tabs) — the per-project
// reads, membership writes, and the tabs trio (plan §3.7 recipe).
import type {
  OpenKbProfile,
  Project,
  ProjectInput,
  ProjectMember,
  ProjectMemberInput,
  ProjectSummary,
  ProjectTab,
  ProjectTabInput,
  ProjectTabUpdateInput,
  ProjectUpdateInput,
} from '../types'
import { defaultProjectTabKeys, projectTabDefinitionByKey } from '../lib/projectTabs'
import type { KbClient } from './client'
import { liveRows, normalizeSingle, scoped, softDelete, unwrap } from './runtime'
import { projectKeys } from './projects/kbKeys'

const PROJECT_SELECT = `
  id,
  organisation_id,
  team_id,
  name,
  identifier,
  description_text,
  status,
  visibility,
  sort_order,
  created_at,
  updated_at,
  team:teams!projects_team_id_fkey(id, name, slug, description_text, status, metadata)
`

const PROJECT_MEMBER_SELECT = `
  id,
  organisation_id,
  project_id,
  profile_id,
  role,
  created_by,
  created_at,
  updated_at,
  deleted_at,
  profile:profiles(id, email, full_name, username, avatar_url)
`

const PROJECT_TAB_SELECT = `
  id,
  organisation_id,
  project_id,
  tab_key,
  label,
  sort_order,
  metadata,
  created_by,
  updated_by,
  created_at,
  updated_at,
  deleted_at
`

const normalizeIdentifier = (value: string) =>
  value.trim().toUpperCase().replace(/[^A-Z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 12)

type ProjectRow = Omit<Project, 'team'> & {
  team?: Project['team'] | Project['team'][] | null
}

const normalizeProject = (row: ProjectRow): Project => ({
  ...row,
  team: normalizeSingle(row.team),
})

export const buildProjectIdentifier = (name: string) => {
  const parts = name.trim().split(/\s+/).filter(Boolean)
  const acronym = parts.map((part) => part[0]).join('')
  return normalizeIdentifier(acronym.length >= 2 ? acronym : name) || 'KB'
}

export const defaultProjectTabsForProject = (
  organisationId: string,
  projectId: string,
): ProjectTab[] =>
  defaultProjectTabKeys.map((tabKey, index) => {
    const definition = projectTabDefinitionByKey.get(tabKey)
    return {
      id: `default-${projectId}-${tabKey}`,
      organisation_id: organisationId,
      project_id: projectId,
      tab_key: tabKey,
      label: definition?.label ?? tabKey,
      sort_order: (index + 1) * 10,
      metadata: tabKey === 'list' ? { required: true } : {},
      created_by: null,
      updated_by: null,
      created_at: new Date(0).toISOString(),
      updated_at: null,
      deleted_at: null,
    }
  })

export const createProjectsModule = (client: KbClient) => {
  const keys = {
    byId: projectKeys.detail,
    members: projectKeys.members,
    tabs: projectKeys.tabs,
  }

  const fetch = {
    all: async (organisationId: string): Promise<Project[]> => {
      const rows = (await unwrap(
        liveRows(scoped(client.from('projects').select(PROJECT_SELECT), organisationId))
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: false }),
      )) as unknown as ProjectRow[]
      return rows.map(normalizeProject)
    },
    byId: async (organisationId: string, projectId: string): Promise<Project> => {
      const row = (await unwrap(
        liveRows(scoped(client.from('projects').select(PROJECT_SELECT), organisationId).eq('id', projectId)).single(),
      )) as unknown as ProjectRow
      return normalizeProject(row)
    },
    summary: async (organisationId: string): Promise<ProjectSummary> => {
      const [projects, issues, cycles, modules] = await Promise.all([
        liveRows(scoped(client.from('projects').select('id', { count: 'exact', head: true }), organisationId)),
        liveRows(scoped(client.from('issues').select('id', { count: 'exact', head: true }), organisationId)),
        liveRows(scoped(client.from('cycles').select('id', { count: 'exact', head: true }), organisationId)),
        liveRows(scoped(client.from('modules').select('id', { count: 'exact', head: true }), organisationId)),
      ])

      const error = [projects.error, issues.error, cycles.error, modules.error].find(Boolean)
      if (error) throw error

      return {
        project_count: projects.count ?? 0,
        issue_count: issues.count ?? 0,
        cycle_count: cycles.count ?? 0,
        module_count: modules.count ?? 0,
      }
    },
    members: async (organisationId: string, projectId: string): Promise<ProjectMember[]> => {
      const rows = (await unwrap(
        liveRows(
          scoped(client.from('project_members').select(PROJECT_MEMBER_SELECT), organisationId).eq(
            'project_id',
            projectId,
          ),
        )
          .order('role', { ascending: true })
          .order('created_at', { ascending: true }),
      )) as Array<ProjectMember & { profile: OpenKbProfile | OpenKbProfile[] | null }>
      return rows.map((row) => ({ ...row, profile: normalizeSingle(row.profile) }))
    },
    tabs: async (organisationId: string, projectId: string): Promise<ProjectTab[]> => {
      const rows = (await unwrap(
        liveRows(
          scoped(client.from('project_tabs').select(PROJECT_TAB_SELECT), organisationId).eq('project_id', projectId),
        )
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true }),
      )) as unknown as ProjectTab[]
      return rows.length > 0 ? rows : defaultProjectTabsForProject(organisationId, projectId)
    },
  }

  const mutations = {
    create: async (input: ProjectInput): Promise<Project> => {
      const payload = {
        organisation_id: input.organisation_id,
        team_id: input.team_id || null,
        name: input.name.trim(),
        identifier: normalizeIdentifier(input.identifier),
        description_text: input.description_text?.trim() || null,
      }

      const row = (await unwrap(
        client.from('projects').insert(payload).select(PROJECT_SELECT).single(),
      )) as unknown as ProjectRow
      return normalizeProject(row)
    },
    update: async ({ id, organisation_id, ...input }: ProjectUpdateInput): Promise<Project> => {
      const payload = {
        ...input,
        name: input.name?.trim(),
        description_text: input.description_text?.trim() || input.description_text,
        team_id: input.team_id === undefined ? undefined : input.team_id || null,
      }

      const row = (await unwrap(
        client
          .from('projects')
          .update(payload)
          .eq('organisation_id', organisation_id)
          .eq('id', id)
          .select(PROJECT_SELECT)
          .single(),
      )) as unknown as ProjectRow
      return normalizeProject(row)
    },
    upsertMember: async (input: ProjectMemberInput): Promise<ProjectMember> => {
      const row = (await unwrap(
        client
          .from('project_members')
          .upsert(
            {
              organisation_id: input.organisation_id,
              project_id: input.project_id,
              profile_id: input.profile_id,
              role: input.role,
              deleted_at: null,
            },
            { onConflict: 'project_id,profile_id' },
          )
          .select(PROJECT_MEMBER_SELECT)
          .single(),
      )) as ProjectMember & { profile: OpenKbProfile | OpenKbProfile[] | null }
      return { ...row, profile: normalizeSingle(row.profile) }
    },
    removeMember: ({ organisationId, memberId }: { organisationId: string; memberId: string }) =>
      softDelete(client, 'project_members', organisationId, memberId),
    addTab: async (input: ProjectTabInput): Promise<ProjectTab> => {
      const payload = {
        organisation_id: input.organisation_id,
        project_id: input.project_id,
        tab_key: input.tab_key,
        label: input.label.trim(),
        sort_order: input.sort_order ?? 0,
        metadata: input.metadata ?? {},
      }

      const row = await unwrap(client.from('project_tabs').insert(payload).select(PROJECT_TAB_SELECT).single())
      return row as unknown as ProjectTab
    },
    updateTab: async ({
      id,
      organisation_id,
      project_id,
      ...input
    }: ProjectTabUpdateInput): Promise<ProjectTab> => {
      const payload = {
        ...input,
        label: input.label?.trim(),
      }

      const row = await unwrap(
        client
          .from('project_tabs')
          .update(payload)
          .eq('organisation_id', organisation_id)
          .eq('project_id', project_id)
          .eq('id', id)
          .select(PROJECT_TAB_SELECT)
          .single(),
      )
      return row as unknown as ProjectTab
    },
    // Tab removal routes through updateTab: same table, same match, plus a
    // select-back that fails loudly when nothing matched.
    removeTab: (input: Pick<ProjectTabUpdateInput, 'id' | 'organisation_id' | 'project_id'>) =>
      mutations.updateTab({ ...input, deleted_at: new Date().toISOString() }),
  }

  const invalidates = {
    create: (input: ProjectInput) => [projectKeys.all(input.organisation_id), projectKeys.summary(input.organisation_id)],
    update: (input: ProjectUpdateInput) => [projectKeys.all(input.organisation_id)],
    upsertMember: (input: ProjectMemberInput) => [
      projectKeys.members(input.organisation_id, input.project_id),
    ],
    removeMember: (input: { organisationId: string; memberId: string }) => [
      projectKeys.membersRoot(input.organisationId),
    ],
    addTab: (input: ProjectTabInput) => [projectKeys.tabs(input.organisation_id, input.project_id)],
    updateTab: (input: ProjectTabUpdateInput) => [
      projectKeys.tabs(input.organisation_id, input.project_id),
    ],
    removeTab: (input: Pick<ProjectTabUpdateInput, 'id' | 'organisation_id' | 'project_id'>) => [
      projectKeys.tabs(input.organisation_id, input.project_id),
    ],
  }

  return { keys, fetch, mutations, invalidates }
}