// Label definitions (table labels) — org-wide with optional project scoping (plan §4: labels concept).
import type { IssueLabel, IssueLabelInput } from '../../../types'
import type { KbClient, KbRow } from '../../client'
import { issueKeys } from '../kbKeys'
import { liveRows, scoped, unwrap } from '../../runtime'

export const LABEL_SELECT = 'id, organisation_id, project_id, name, color, parent_id'

const toIssueLabel = (row: KbRow): IssueLabel => row as unknown as IssueLabel

export const createLabelsModule = (client: KbClient) => {
  const fetch = {
    all: async (organisationId: string, projectId?: string | null): Promise<IssueLabel[]> => {
      let query = liveRows(scoped(client.from('labels').select(LABEL_SELECT), organisationId)).order('name', {
        ascending: true,
      })

      if (projectId) {
        query = query.or(`project_id.eq.${projectId},project_id.is.null`)
      }

      const rows = await unwrap(query)
      return (rows ?? []).map(toIssueLabel)
    },
  }

  const mutations = {
    create: async (input: IssueLabelInput): Promise<IssueLabel> => {
      const payload = {
        organisation_id: input.organisation_id,
        project_id: input.project_id || null,
        name: input.name.trim(),
        color: input.color,
      }

      const row = await unwrap(client.from('labels').insert(payload).select(LABEL_SELECT).single())
      return toIssueLabel(row)
    },
  }

  const invalidates = {
    create: (input: IssueLabelInput) => [issueKeys.labels(input.organisation_id, input.project_id)],
  }

  return { fetch, mutations, invalidates }
}