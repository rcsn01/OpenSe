// Issue assignees with profile enrichment — single-issue, project and batched fetches (plan §4: assignees concept).
import type { IssueAssignee, OpenKbProfile } from '../../../types'
import type { KbClient, KbRow } from '../../client'
import { issueKeys } from '../kbKeys'
import { fireAndForget, journalIssueActivity, liveRows, profilesById, scoped, softDelete, unwrap } from '../../runtime'

export const ASSIGNEE_SELECT = 'id, organisation_id, project_id, issue_id, profile_id'

export interface AddIssueAssigneeInput {
  organisationId: string
  projectId: string
  issueId: string
  profileId: string
}

export interface RemoveIssueAssigneeInput {
  organisationId: string
  issueId: string
  assigneeId: string
}

const toAssigneeRow = (row: KbRow): Omit<IssueAssignee, 'profile'> => row as unknown as Omit<IssueAssignee, 'profile'>

const withProfiles = (
  rows: Array<Omit<IssueAssignee, 'profile'>>,
  profileById: Map<string, OpenKbProfile>,
): IssueAssignee[] =>
  rows.map((row) => ({
    ...row,
    profile: row.profile_id ? profileById.get(row.profile_id) ?? null : null,
  }))

export const createAssigneesModule = (client: KbClient) => {
  const keys = {
    forIssue: issueKeys.assignees,
    forProject: issueKeys.projectAssignees,
  }

  const fetch = {
    forIssue: async (organisationId: string, issueId: string): Promise<IssueAssignee[]> => {
      const rows = (await unwrap(
        liveRows(
          scoped(client.from('issue_assignees').select(ASSIGNEE_SELECT), organisationId).eq('issue_id', issueId),
        ).order('created_at', { ascending: true }),
      )).map(toAssigneeRow)

      const profileById = await profilesById(client, rows.map((row) => row.profile_id))
      return withProfiles(rows, profileById)
    },

    forProject: async (organisationId: string, projectId: string): Promise<IssueAssignee[]> => {
      const rows = (await unwrap(
        liveRows(
          scoped(client.from('issue_assignees').select(ASSIGNEE_SELECT), organisationId).eq('project_id', projectId),
        ).order('created_at', { ascending: true }),
      )).map(toAssigneeRow)

      const profileById = await profilesById(client, rows.map((row) => row.profile_id))
      return withProfiles(rows, profileById)
    },

    forIssues: async (organisationId: string, issueIds: string[]): Promise<IssueAssignee[]> => {
      const ids = Array.from(new Set(issueIds.filter(Boolean)))
      if (ids.length === 0) return []

      const rows = (await unwrap(
        liveRows(
          scoped(client.from('issue_assignees').select(ASSIGNEE_SELECT), organisationId).in('issue_id', ids),
        ).order('created_at', { ascending: true }),
      )).map(toAssigneeRow)

      const profileById = await profilesById(client, rows.map((row) => row.profile_id))
      return withProfiles(rows, profileById)
    },
  }

  const mutations = {
    add: async (input: AddIssueAssigneeInput): Promise<IssueAssignee> => {
      const row = await unwrap(
        client
          .from('issue_assignees')
          .insert({
            organisation_id: input.organisationId,
            project_id: input.projectId,
            issue_id: input.issueId,
            profile_id: input.profileId,
          })
          .select(ASSIGNEE_SELECT)
          .single(),
      ).then((data) => toAssigneeRow(data))

      const assignee: IssueAssignee = { ...row, profile: null }
      await fireAndForget(
        journalIssueActivity(client, {
          organisationId: input.organisationId,
          projectId: input.projectId,
          issueId: input.issueId,
          event: 'assignee.added',
          title: 'Added assignee',
          entity: 'issue_assignee',
          entityId: assignee.id,
          current: { profile_id: input.profileId },
        }),
      )
      return assignee
    },

    remove: async (input: RemoveIssueAssigneeInput): Promise<void> => {
      const { data } = await scoped(
        client.from('issue_assignees').select(ASSIGNEE_SELECT),
        input.organisationId,
      )
        .eq('id', input.assigneeId)
        .maybeSingle()
      const assignee = data ? toAssigneeRow(data) : null

      // issue_assignees soft-deletes write only deleted_at — no status column in the payload.
      await softDelete(client, 'issue_assignees', input.organisationId, input.assigneeId)

      if (assignee?.project_id && assignee.issue_id) {
        await fireAndForget(
          journalIssueActivity(client, {
            organisationId: input.organisationId,
            projectId: assignee.project_id,
            issueId: assignee.issue_id,
            event: 'assignee.removed',
            title: 'Removed assignee',
            entity: 'issue_assignee',
            entityId: input.assigneeId,
            previous: { profile_id: assignee.profile_id },
          }),
        )
      }
    },
  }

  const invalidates = {
    add: (input: AddIssueAssigneeInput) => [
      issueKeys.assignees(input.organisationId, input.issueId),
      issueKeys.activities(input.organisationId, input.issueId),
    ],
    remove: (input: RemoveIssueAssigneeInput) => [
      issueKeys.assignees(input.organisationId, input.issueId),
      issueKeys.activities(input.organisationId, input.issueId),
    ],
  }

  return { keys, fetch, mutations, invalidates }
}