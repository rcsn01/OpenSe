// State definitions (table states) — org-wide with optional project scoping (plan §4: states concept).
import type { IssueState, IssueStateInput } from '../../../types'
import type { KbClient, KbRow } from '../../client'
import { issueKeys } from '../kbKeys'
import { liveRows, scoped, unwrap } from '../../runtime'

export const STATE_SELECT = 'id, organisation_id, project_id, name, group_key, color, sort_order, is_default'

const toIssueState = (row: KbRow): IssueState => row as unknown as IssueState

export const createStatesModule = (client: KbClient) => {
  const fetch = {
    all: async (organisationId: string, projectId?: string | null): Promise<IssueState[]> => {
      let query = liveRows(scoped(client.from('states').select(STATE_SELECT), organisationId))
        .order('sort_order', { ascending: true })
        .order('created_at', { ascending: true })

      if (projectId) {
        query = query.or(`project_id.eq.${projectId},project_id.is.null`)
      }

      const rows = await unwrap(query)
      return (rows ?? []).map(toIssueState)
    },
  }

  const mutations = {
    create: async (input: IssueStateInput): Promise<IssueState> => {
      const row = await unwrap(
        client
          .from('states')
          .insert({
            organisation_id: input.organisation_id,
            project_id: input.project_id,
            name: input.name.trim(),
            group_key: input.group_key,
            color: input.color,
          })
          .select(STATE_SELECT)
          .single(),
      )
      return toIssueState(row)
    },
  }

  const invalidates = {
    create: (input: IssueStateInput) => [issueKeys.states(input.organisation_id, input.project_id)],
  }

  return { fetch, mutations, invalidates }
}