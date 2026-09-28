// Saved issue views (plan §4: views concept). No hooks — useIssueViews/useCreateIssueView are
// dead (no consumers); the module exists so the concept stays adoptable via bindQuery/bindMutation.
import type { SavedIssueView, SavedIssueViewInput } from '../../../types'
import type { KbClient, KbRow } from '../../client'
import { issueKeys } from '../kbKeys'
import { liveRows, scoped, unwrap } from '../../runtime'

export const ISSUE_VIEW_SELECT = `
  id,
  organisation_id,
  project_id,
  name,
  title,
  status,
  payload,
  created_by,
  created_at,
  updated_at,
  deleted_at
`

const toSavedIssueView = (row: KbRow): SavedIssueView => row as unknown as SavedIssueView

export const createViewsModule = (client: KbClient) => {
  const fetch = {
    all: async (organisationId: string): Promise<SavedIssueView[]> => {
      const rows = await unwrap(
        liveRows(scoped(client.from('issue_views').select(ISSUE_VIEW_SELECT), organisationId)).order('created_at', {
          ascending: false,
        }),
      )
      return (rows ?? []).map(toSavedIssueView)
    },
  }

  const mutations = {
    create: async (input: SavedIssueViewInput): Promise<SavedIssueView> => {
      const payload = {
        filters: input.filters,
        view: input.view,
      }

      const row = await unwrap(
        client
          .from('issue_views')
          .insert({
            organisation_id: input.organisation_id,
            project_id: input.project_id || null,
            name: input.name.trim(),
            title: input.name.trim(),
            status: 'active',
            payload,
          })
          .select(ISSUE_VIEW_SELECT)
          .single(),
      )
      return toSavedIssueView(row)
    },
  }

  const invalidates = {
    create: (input: SavedIssueViewInput) => [issueKeys.views(input.organisation_id)],
  }

  return { fetch, mutations, invalidates }
}