// Personal items (tables user_favorites / user_recent_visits) — favorites and
// recent-visit history per profile, one module per concept (plan §3.7 recipe).
import type { KbClient } from './client'
import { liveRows, scoped, softDelete, unwrap } from './runtime'
import { personalKeys } from './personal/kbKeys'
import type { OpenKbPersonalItem, OpenKbVisitKind } from '../types'

const PERSONAL_ITEM_SELECT = `
  id,
  organisation_id,
  project_id,
  issue_id,
  profile_id,
  name,
  title,
  description_text,
  status,
  payload,
  created_by,
  created_at,
  updated_at,
  deleted_at
`

export type PersonalItemInput = {
  organisationId: string
  profileId: string
  kind: OpenKbVisitKind
  projectId?: string | null
  issueId?: string | null
  title: string
  description?: string | null
  status?: string | null
  route: string
  identifier?: string | null
}

const entityFilter = <T extends { eq: (column: string, value: string) => T }>(
  query: T,
  input: Pick<PersonalItemInput, 'kind' | 'projectId' | 'issueId'>,
) : T => {
  if (input.kind === 'project') return query.eq('project_id', input.projectId ?? '')
  return query.eq('issue_id', input.issueId ?? '')
}

const toPayload = (input: PersonalItemInput) => ({
  route: input.route,
  identifier: input.identifier ?? null,
  description: input.description ?? null,
})

const toRow = (input: PersonalItemInput) => ({
  organisation_id: input.organisationId,
  profile_id: input.profileId,
  name: input.kind,
  project_id: input.projectId ?? null,
  issue_id: input.issueId ?? null,
  title: input.title.trim(),
  description_text: input.description?.trim() || null,
  status: input.status ?? 'active',
  payload: toPayload(input),
})

export const createPersonalModule = (client: KbClient) => {
  const findPersonalItem = async (
    table: 'user_favorites' | 'user_recent_visits',
    input: Pick<PersonalItemInput, 'organisationId' | 'profileId' | 'kind' | 'projectId' | 'issueId'>,
  ): Promise<OpenKbPersonalItem | null> => {
    let query = liveRows(
      scoped(client.from(table).select(PERSONAL_ITEM_SELECT), input.organisationId)
        .eq('profile_id', input.profileId)
        .eq('name', input.kind),
    )

    query = entityFilter(query, input)

    const row = await unwrap(query.maybeSingle())
    return (row ?? null) as OpenKbPersonalItem | null
  }

  const fetch = {
    favorites: async ({
      organisationId,
      profileId,
    }: {
      organisationId: string
      profileId: string
    }): Promise<OpenKbPersonalItem[]> => {
      const rows = await unwrap(
        liveRows(
          scoped(client.from('user_favorites').select(PERSONAL_ITEM_SELECT), organisationId).eq(
            'profile_id',
            profileId,
          ),
        ).order('created_at', { ascending: false }),
      )
      return (rows ?? []) as OpenKbPersonalItem[]
    },
    recent: async ({
      organisationId,
      profileId,
    }: {
      organisationId: string
      profileId: string
    }): Promise<OpenKbPersonalItem[]> => {
      const rows = await unwrap(
        liveRows(
          scoped(client.from('user_recent_visits').select(PERSONAL_ITEM_SELECT), organisationId).eq(
            'profile_id',
            profileId,
          ),
        )
          .order('updated_at', { ascending: false, nullsFirst: false })
          .order('created_at', { ascending: false })
          .limit(20),
      )
      return (rows ?? []) as OpenKbPersonalItem[]
    },
  }

  const mutations = {
    addFavorite: async (input: PersonalItemInput): Promise<OpenKbPersonalItem> => {
      const existing = await findPersonalItem('user_favorites', input)
      if (existing) return existing

      const row = await unwrap(client.from('user_favorites').insert(toRow(input)).select(PERSONAL_ITEM_SELECT).single())
      return row as OpenKbPersonalItem
    },
    removeFavorite: ({ organisationId, favoriteId }: { organisationId: string; favoriteId: string }) =>
      softDelete(client, 'user_favorites', organisationId, favoriteId),
    recordRecentVisit: async (input: PersonalItemInput): Promise<OpenKbPersonalItem> => {
      const existing = await findPersonalItem('user_recent_visits', input)
      const row = toRow(input)

      if (existing) {
        const updated = await unwrap(
          client
            .from('user_recent_visits')
            .update({
              title: row.title,
              description_text: row.description_text,
              status: row.status,
              payload: row.payload,
            })
            .eq('organisation_id', input.organisationId)
            .eq('id', existing.id)
            .select(PERSONAL_ITEM_SELECT)
            .single(),
        )
        return updated as OpenKbPersonalItem
      }

      const inserted = await unwrap(
        client.from('user_recent_visits').insert(row).select(PERSONAL_ITEM_SELECT).single(),
      )
      return inserted as OpenKbPersonalItem
    },
  }

  const invalidates = {
    addFavorite: (input: PersonalItemInput) => [personalKeys.favorites(input.organisationId, input.profileId)],
    removeFavorite: (input: { organisationId: string; favoriteId: string }) => [
      personalKeys.all(input.organisationId),
    ],
    recordRecentVisit: (input: PersonalItemInput) => [personalKeys.recent(input.organisationId, input.profileId)],
  }

  return { fetch, mutations, invalidates }
}