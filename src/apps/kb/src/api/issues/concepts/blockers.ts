// Issue blockers, single-issue and batched fetches (plan §4: blockers concept).
import type { Issue, IssueBlocker } from '../../../types'
import type { KbClient, KbRow } from '../../client'
import { issueKeys } from '../kbKeys'
import { fireAndForget, issuesById, journalIssueActivity, liveRows, scoped, softDelete, unwrap } from '../../runtime'

export const ISSUE_BLOCKER_SELECT = `
  id,
  organisation_id,
  project_id,
  issue_id,
  blocker_issue_id,
  created_by,
  created_at,
  updated_at,
  deleted_at
`

export interface AddIssueBlockerInput {
  organisationId: string
  projectId: string
  issueId: string
  blockerIssueId: string
}

export interface RemoveIssueBlockerInput {
  organisationId: string
  issueId: string
  blockerId: string
}

const toBlockerRow = (row: KbRow): Omit<IssueBlocker, 'blocker_issue'> => row as unknown as Omit<IssueBlocker, 'blocker_issue'>

const withBlockerIssues = (
  rows: Array<Omit<IssueBlocker, 'blocker_issue'>>,
  issuesById: Map<string, Issue>,
): IssueBlocker[] =>
  rows.map((row) => ({
    ...row,
    blocker_issue: row.blocker_issue_id ? issuesById.get(row.blocker_issue_id) ?? null : null,
  }))

export const createBlockersModule = (client: KbClient) => {
  const keys = {
    forIssue: issueKeys.blockers,
  }

  const fetch = {
    forIssue: async (organisationId: string, issueId: string): Promise<IssueBlocker[]> => {
      const rows = (await unwrap(
        liveRows(
          scoped(client.from('issue_blockers').select(ISSUE_BLOCKER_SELECT), organisationId).eq('issue_id', issueId),
        ).order('created_at', { ascending: true }),
      )).map(toBlockerRow)

      const blockersById = await issuesById(client, organisationId, rows.map((row) => row.blocker_issue_id))
      return withBlockerIssues(rows, blockersById)
    },

    forIssues: async (organisationId: string, issueIds: string[]): Promise<IssueBlocker[]> => {
      const uniqueIssueIds = Array.from(new Set(issueIds.filter(Boolean)))
      if (uniqueIssueIds.length === 0) return []

      const rows = (await unwrap(
        liveRows(
          scoped(client.from('issue_blockers').select(ISSUE_BLOCKER_SELECT), organisationId).in('issue_id', uniqueIssueIds),
        ).order('created_at', { ascending: true }),
      )).map(toBlockerRow)

      const blockersById = await issuesById(client, organisationId, rows.map((row) => row.blocker_issue_id))
      return withBlockerIssues(rows, blockersById)
    },
  }

  const mutations = {
    add: async (input: AddIssueBlockerInput): Promise<IssueBlocker> => {
      const row = await unwrap(
        client
          .from('issue_blockers')
          .insert({
            organisation_id: input.organisationId,
            project_id: input.projectId,
            issue_id: input.issueId,
            blocker_issue_id: input.blockerIssueId,
            status: 'active',
          })
          .select(ISSUE_BLOCKER_SELECT)
          .single(),
      ).then((data) => toBlockerRow(data))

      const blockersById = await issuesById(client, input.organisationId, [input.blockerIssueId])
      await fireAndForget(
        journalIssueActivity(client, {
          organisationId: input.organisationId,
          projectId: input.projectId,
          issueId: input.issueId,
          event: 'blocker.added',
          title: 'Added blocker',
          description: row.blocker_issue_id ? blockersById.get(row.blocker_issue_id)?.title : null,
          entity: 'issue_blocker',
          entityId: row.id,
          current: { blocker_issue_id: input.blockerIssueId },
        }),
      )
      return withBlockerIssues([row], blockersById)[0]
    },

    remove: async (input: RemoveIssueBlockerInput): Promise<void> => {
      const { data } = await scoped(
        client.from('issue_blockers').select(ISSUE_BLOCKER_SELECT),
        input.organisationId,
      )
        .eq('id', input.blockerId)
        .maybeSingle()
      const blocker = data ? toBlockerRow(data) : null

      await softDelete(client, 'issue_blockers', input.organisationId, input.blockerId)

      if (blocker?.project_id && blocker.issue_id) {
        await fireAndForget(
          journalIssueActivity(client, {
            organisationId: input.organisationId,
            projectId: blocker.project_id,
            issueId: blocker.issue_id,
            event: 'blocker.removed',
            title: 'Removed blocker',
            entity: 'issue_blocker',
            entityId: input.blockerId,
            previous: { blocker_issue_id: blocker.blocker_issue_id },
          }),
        )
      }
    },
  }

  const invalidates = {
    add: (input: AddIssueBlockerInput) => [
      issueKeys.blockers(input.organisationId, input.issueId),
      issueKeys.activities(input.organisationId, input.issueId),
    ],
    remove: (input: RemoveIssueBlockerInput) => [
      issueKeys.blockers(input.organisationId, input.issueId),
      issueKeys.activities(input.organisationId, input.issueId),
    ],
  }

  return { keys, fetch, mutations, invalidates }
}