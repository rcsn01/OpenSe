// Teams (table teams / team_members) — org-wide team membership, one module per
// concept (plan §3.3). The pure helpers stay module-level; everything that touches
// the wire goes through the client seam.
import { getRandomOpenKbLightColor, normalizeHexColor } from '../lib/openKbColors'
import type {
  OpenKbProfile,
  OpenKbTeam,
  OpenKbTeamInput,
  OpenKbTeamMember,
  OpenKbTeamMemberInput,
  OpenKbTeamMemberRemoveInput,
  OpenKbTeamUpdateInput,
} from '../types'
import type { KbClient } from './client'
import { liveRows, normalizeSingle, scoped, softDelete, unwrap } from './runtime'
import { projectKeys } from './projects/kbKeys'
import { teamKeys } from './teams/kbKeys'

const TEAM_SELECT = `
  id,
  organisation_id,
  name,
  slug,
  description_text,
  status,
  metadata,
  created_by,
  created_at,
  updated_at,
  deleted_at
`

const TEAM_MEMBER_SELECT = `
  id,
  organisation_id,
  team_id,
  profile_id,
  created_by,
  created_at,
  updated_at,
  deleted_at,
  profile:profiles(id, email, full_name, username, avatar_url)
`

export const buildTeamSlug = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 48)

export const buildTeamInsertPayload = (input: OpenKbTeamInput) => {
  const metadata = input.metadata && typeof input.metadata === 'object' && !Array.isArray(input.metadata)
    ? { ...input.metadata }
    : {}
  metadata.color = normalizeHexColor(metadata.color) ?? getRandomOpenKbLightColor()

  return {
    organisation_id: input.organisation_id,
    name: input.name.trim(),
    slug: buildTeamSlug(input.slug || input.name),
    description_text: input.description_text?.trim() || null,
    status: 'active',
    metadata,
    project_id: null,
    issue_id: null,
  }
}

export const createTeamsModule = (client: KbClient) => {
  const fetch = {
    all: async (organisationId: string): Promise<OpenKbTeam[]> => {
      const rows = await unwrap(
        liveRows(scoped(client.from('teams').select(TEAM_SELECT), organisationId)).order('name', { ascending: true }),
      )
      return (rows ?? []) as OpenKbTeam[]
    },
    members: async (organisationId: string, teamId?: string | null): Promise<OpenKbTeamMember[]> => {
      let query = liveRows(scoped(client.from('team_members').select(TEAM_MEMBER_SELECT), organisationId)).order(
        'created_at',
        { ascending: true },
      )

      if (teamId) {
        query = query.eq('team_id', teamId)
      }

      const rows = await unwrap(query)
      return ((rows ?? []) as Array<OpenKbTeamMember & { profile: OpenKbProfile | OpenKbProfile[] | null }>).map(
        (row) => ({ ...row, profile: normalizeSingle(row.profile) }),
      )
    },
  }

  const mutations = {
    create: async (input: OpenKbTeamInput): Promise<OpenKbTeam> => {
      const row = await unwrap(client.from('teams').insert(buildTeamInsertPayload(input)).select(TEAM_SELECT).single())
      return row as OpenKbTeam
    },
    update: async ({ id, organisation_id, ...input }: OpenKbTeamUpdateInput): Promise<OpenKbTeam> => {
      const payload = {
        ...input,
        name: input.name?.trim(),
        slug: input.slug === undefined ? undefined : input.slug ? buildTeamSlug(input.slug) : null,
        description_text: input.description_text?.trim() || input.description_text,
        project_id: null,
        issue_id: null,
      }

      const row = await unwrap(
        client
          .from('teams')
          .update(payload)
          .eq('organisation_id', organisation_id)
          .eq('id', id)
          .select(TEAM_SELECT)
          .single(),
      )
      return row as OpenKbTeam
    },
    delete: (input: { organisationId: string; teamId: string }) =>
      softDelete(client, 'teams', input.organisationId, input.teamId),
    addMember: async (input: OpenKbTeamMemberInput): Promise<OpenKbTeamMember> => {
      const row = (await unwrap(
        client
          .from('team_members')
          .insert({
            organisation_id: input.organisation_id,
            team_id: input.team_id,
            profile_id: input.profile_id,
          })
          .select(TEAM_MEMBER_SELECT)
          .single(),
      )) as OpenKbTeamMember & { profile: OpenKbProfile | OpenKbProfile[] | null }
      return { ...row, profile: normalizeSingle(row.profile) }
    },
    removeMember: (input: OpenKbTeamMemberRemoveInput) =>
      softDelete(client, 'team_members', input.organisationId, input.memberId),
  }

  const invalidates = {
    create: (input: OpenKbTeamInput) => [teamKeys.all(input.organisation_id)],
    update: (input: OpenKbTeamUpdateInput) => [
      teamKeys.all(input.organisation_id),
      projectKeys.all(input.organisation_id),
    ],
    delete: (input: { organisationId: string; teamId: string }) => [
      teamKeys.all(input.organisationId),
      projectKeys.all(input.organisationId),
    ],
    addMember: (input: OpenKbTeamMemberInput) => [
      teamKeys.members(input.organisation_id, input.team_id),
      teamKeys.members(input.organisation_id),
    ],
    removeMember: (input: OpenKbTeamMemberRemoveInput) => [teamKeys.membersRoot(input.organisationId)],
  }

  return { fetch, mutations, invalidates }
}