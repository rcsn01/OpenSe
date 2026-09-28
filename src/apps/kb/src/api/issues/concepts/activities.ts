// Issue activity journal reads with actor profile enrichment (plan §4: activities concept).
import type { IssueActivity } from '../../../types'
import type { KbClient, KbRow } from '../../client'
import { ISSUE_ACTIVITY_SELECT } from '../../runtime'
import { issueKeys } from '../kbKeys'
import { liveRows, profilesById, scoped, unwrap } from '../../runtime'

const toActivityRow = (row: KbRow): Omit<IssueActivity, 'actor_profile'> => row as unknown as Omit<IssueActivity, 'actor_profile'>

export const createActivitiesModule = (client: KbClient) => {
  const keys = {
    forIssue: issueKeys.activities,
  }

  const fetch = {
    forIssue: async (organisationId: string, issueId: string): Promise<IssueActivity[]> => {
      const rows = (await unwrap(
        liveRows(
          scoped(client.from('issue_activities').select(ISSUE_ACTIVITY_SELECT), organisationId).eq('issue_id', issueId),
        ).order('created_at', { ascending: false }),
      )).map(toActivityRow)

      const actorsById = await profilesById(client, rows.map((row) => row.actor_profile_id ?? row.created_by))
      return rows.map((row) => ({
        ...row,
        actor_profile: actorsById.get(row.actor_profile_id ?? row.created_by ?? '') ?? null,
      }))
    },
  }

  return { keys, fetch }
}