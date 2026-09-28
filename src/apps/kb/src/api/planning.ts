// Planning (tables cycles / modules / estimate_points / cycle_issues /
// module_issues, with estimates embedded) — the per-project planning reads and
// the issue link writers (plan §3.7 recipe).
import type { KbClient } from './client'
import { liveRows, normalizeSingle, scoped, softDelete, unwrap } from './runtime'
import { projectKeys } from './projects/kbKeys'
import { planningKeys } from './planning/kbKeys'
import type {
  Cycle,
  CycleInput,
  CycleIssueLink,
  Estimate,
  EstimatePoint,
  ModuleInput,
  ModuleIssueLink,
  ProjectModule,
} from '../types'

const CYCLE_SELECT = `
  id,
  organisation_id,
  project_id,
  name,
  description_text,
  starts_at,
  ends_at,
  status,
  created_by,
  updated_by,
  created_at,
  updated_at,
  deleted_at,
  project:projects(id, name, identifier)
`

const MODULE_SELECT = `
  id,
  organisation_id,
  project_id,
  name,
  description_text,
  lead_profile_id,
  status,
  created_by,
  updated_by,
  created_at,
  updated_at,
  deleted_at,
  project:projects(id, name, identifier)
`

const ESTIMATE_POINT_SELECT = `
  id,
  organisation_id,
  project_id,
  estimate_id,
  name,
  value,
  sort_order,
  created_at,
  updated_at,
  deleted_at,
  estimate:estimates(
    id,
    organisation_id,
    project_id,
    name,
    description_text,
    created_by,
    updated_by,
    created_at,
    updated_at,
    deleted_at,
    project:projects(id, name, identifier)
  )
`

const CYCLE_ISSUE_SELECT = `
  id,
  organisation_id,
  project_id,
  issue_id,
  cycle_id,
  cycle:cycles(
    id,
    organisation_id,
    project_id,
    name,
    description_text,
    starts_at,
    ends_at,
    status,
    created_by,
    updated_by,
    created_at,
    updated_at,
    deleted_at,
    project:projects(id, name, identifier)
  )
`

const MODULE_ISSUE_SELECT = `
  id,
  organisation_id,
  project_id,
  issue_id,
  module_id,
  module:modules(
    id,
    organisation_id,
    project_id,
    name,
    description_text,
    lead_profile_id,
    status,
    created_by,
    updated_by,
    created_at,
    updated_at,
    deleted_at,
    project:projects(id, name, identifier)
  )
`

type CycleLinkRow = CycleIssueLink & { cycle: Cycle | Cycle[] | null }
type ModuleLinkRow = ModuleIssueLink & { module: ProjectModule | ProjectModule[] | null }

const withNormalizedCycle = (row: CycleLinkRow): CycleIssueLink => ({
  ...row,
  cycle: normalizeSingle(row.cycle),
})

const withNormalizedModule = (row: ModuleLinkRow): ModuleIssueLink => ({
  ...row,
  module: normalizeSingle(row.module),
})

export const createPlanningModule = (client: KbClient) => {
  const keys = {
    issueCycleLinks: planningKeys.issueCycles,
    issueModuleLinks: planningKeys.issueModules,
  }

  const fetch = {
    cycles: async ({
      organisationId,
      projectId,
    }: {
      organisationId: string
      projectId?: string | null
    }): Promise<Cycle[]> => {
      let query = liveRows(scoped(client.from('cycles').select(CYCLE_SELECT), organisationId))
        .order('starts_at', { ascending: false, nullsFirst: false })
        .order('created_at', { ascending: false })

      if (projectId) {
        query = query.eq('project_id', projectId)
      }

      const rows = await unwrap(query)
      return (rows ?? []) as unknown as Cycle[]
    },
    modules: async ({
      organisationId,
      projectId,
    }: {
      organisationId: string
      projectId?: string | null
    }): Promise<ProjectModule[]> => {
      let query = liveRows(scoped(client.from('modules').select(MODULE_SELECT), organisationId)).order(
        'created_at',
        { ascending: false },
      )

      if (projectId) {
        query = query.eq('project_id', projectId)
      }

      const rows = await unwrap(query)
      return (rows ?? []) as unknown as ProjectModule[]
    },
    estimatePoints: async ({
      organisationId,
      projectId,
    }: {
      organisationId: string
      projectId?: string | null
    }): Promise<EstimatePoint[]> => {
      let query = liveRows(scoped(client.from('estimate_points').select(ESTIMATE_POINT_SELECT), organisationId))
        .order('sort_order', { ascending: true })
        .order('value', { ascending: true })

      if (projectId) {
        query = query.eq('project_id', projectId)
      }

      const rows = await unwrap(query)
      return ((rows ?? []) as Array<EstimatePoint & { estimate: Estimate | Estimate[] | null }>).map((row) => ({
        ...row,
        value: Number(row.value),
        estimate: normalizeSingle(row.estimate),
      }))
    },
    issueCycleLinks: async (organisationId: string, issueId: string): Promise<CycleIssueLink[]> => {
      const rows = (await unwrap(
        liveRows(
          scoped(client.from('cycle_issues').select(CYCLE_ISSUE_SELECT), organisationId).eq('issue_id', issueId),
        ).order('created_at', { ascending: true }),
      )) as unknown as CycleLinkRow[]
      return rows.map(withNormalizedCycle)
    },
    cycleIssueLinks: async ({
      organisationId,
      projectId,
    }: {
      organisationId: string
      projectId?: string | null
    }): Promise<CycleIssueLink[]> => {
      let query = liveRows(
        scoped(client.from('cycle_issues').select(CYCLE_ISSUE_SELECT), organisationId),
      ).order('created_at', { ascending: true })

      if (projectId) {
        query = query.eq('project_id', projectId)
      }

      const rows = (await unwrap(query)) as unknown as CycleLinkRow[]
      return rows.map(withNormalizedCycle)
    },
    issueModuleLinks: async (organisationId: string, issueId: string): Promise<ModuleIssueLink[]> => {
      const rows = (await unwrap(
        liveRows(
          scoped(client.from('module_issues').select(MODULE_ISSUE_SELECT), organisationId).eq('issue_id', issueId),
        ).order('created_at', { ascending: true }),
      )) as unknown as ModuleLinkRow[]
      return rows.map(withNormalizedModule)
    },
    moduleIssueLinks: async ({
      organisationId,
      projectId,
    }: {
      organisationId: string
      projectId?: string | null
    }): Promise<ModuleIssueLink[]> => {
      let query = liveRows(
        scoped(client.from('module_issues').select(MODULE_ISSUE_SELECT), organisationId),
      ).order('created_at', { ascending: true })

      if (projectId) {
        query = query.eq('project_id', projectId)
      }

      const rows = (await unwrap(query)) as unknown as ModuleLinkRow[]
      return rows.map(withNormalizedModule)
    },
  }

  const mutations = {
    createCycle: async (input: CycleInput): Promise<Cycle> => {
      const payload = {
        organisation_id: input.organisation_id,
        project_id: input.project_id,
        name: input.name.trim(),
        description_text: input.description_text?.trim() || null,
        starts_at: input.starts_at || null,
        ends_at: input.ends_at || null,
        status: input.status,
      }

      const row = await unwrap(client.from('cycles').insert(payload).select(CYCLE_SELECT).single())
      return row as unknown as Cycle
    },
    createModule: async (input: ModuleInput): Promise<ProjectModule> => {
      const payload = {
        organisation_id: input.organisation_id,
        project_id: input.project_id,
        name: input.name.trim(),
        description_text: input.description_text?.trim() || null,
        status: input.status,
      }

      const row = await unwrap(client.from('modules').insert(payload).select(MODULE_SELECT).single())
      return row as unknown as ProjectModule
    },
    addIssueCycleLink: async ({
      organisationId,
      projectId,
      issueId,
      cycleId,
    }: {
      organisationId: string
      projectId: string
      issueId: string
      cycleId: string
    }): Promise<CycleIssueLink> => {
      const row = (await unwrap(
        client
          .from('cycle_issues')
          .insert({
            organisation_id: organisationId,
            project_id: projectId,
            issue_id: issueId,
            cycle_id: cycleId,
          })
          .select(CYCLE_ISSUE_SELECT)
          .single(),
      )) as unknown as CycleLinkRow
      return withNormalizedCycle(row)
    },
    removeIssueCycleLink: ({ organisationId, linkId }: { organisationId: string; linkId: string }) =>
      softDelete(client, 'cycle_issues', organisationId, linkId),
    addIssueModuleLink: async ({
      organisationId,
      projectId,
      issueId,
      moduleId,
    }: {
      organisationId: string
      projectId: string
      issueId: string
      moduleId: string
    }): Promise<ModuleIssueLink> => {
      const row = (await unwrap(
        client
          .from('module_issues')
          .insert({
            organisation_id: organisationId,
            project_id: projectId,
            issue_id: issueId,
            module_id: moduleId,
          })
          .select(MODULE_ISSUE_SELECT)
          .single(),
      )) as unknown as ModuleLinkRow
      return withNormalizedModule(row)
    },
    removeIssueModuleLink: ({ organisationId, linkId }: { organisationId: string; linkId: string }) =>
      softDelete(client, 'module_issues', organisationId, linkId),
  }

  const invalidates = {
    createCycle: (input: CycleInput) => [
      planningKeys.cyclesRoot(input.organisation_id),
      projectKeys.summary(input.organisation_id),
    ],
    createModule: (input: ModuleInput) => [
      planningKeys.modulesRoot(input.organisation_id),
      projectKeys.summary(input.organisation_id),
    ],
    addIssueCycleLink: (input: { organisationId: string; projectId: string; issueId: string; cycleId: string }) => [
      planningKeys.issueCycles(input.organisationId, input.issueId),
    ],
    removeIssueCycleLink: (input: { organisationId: string; linkId: string }) => [
      planningKeys.issueCyclesRoot(input.organisationId),
    ],
    addIssueModuleLink: (input: { organisationId: string; projectId: string; issueId: string; moduleId: string }) => [
      planningKeys.issueModules(input.organisationId, input.issueId),
    ],
    removeIssueModuleLink: (input: { organisationId: string; linkId: string }) => [
      planningKeys.issueModulesRoot(input.organisationId),
    ],
  }

  return { keys, fetch, mutations, invalidates }
}