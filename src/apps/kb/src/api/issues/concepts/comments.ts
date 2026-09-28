// Issue comments (plan §4: comments concept).
import type { IssueComment, IssueCommentInput } from '../../../types'
import type { KbClient, KbRow } from '../../client'
import { issueKeys } from '../kbKeys'
import { fireAndForget, journalIssueActivity, liveRows, scoped, unwrap } from '../../runtime'

export const ISSUE_COMMENT_SELECT = `
  id,
  organisation_id,
  project_id,
  issue_id,
  profile_id,
  actor_profile_id,
  description_json,
  description_html,
  description_text,
  created_by,
  created_at,
  updated_at
`

const toIssueComment = (row: KbRow): IssueComment => row as unknown as IssueComment

export const createCommentsModule = (client: KbClient) => {
  const keys = {
    forIssue: issueKeys.comments,
  }

  const fetch = {
    forIssue: async (organisationId: string, issueId: string): Promise<IssueComment[]> => {
      const rows = await unwrap(
        liveRows(
          scoped(client.from('issue_comments').select(ISSUE_COMMENT_SELECT), organisationId).eq('issue_id', issueId),
        ).order('created_at', { ascending: true }),
      )
      return (rows ?? []).map(toIssueComment)
    },
  }

  const mutations = {
    create: async (input: IssueCommentInput): Promise<IssueComment> => {
      const payload = {
        organisation_id: input.organisation_id,
        project_id: input.project_id,
        issue_id: input.issue_id,
        description_json: input.description_json,
        description_html: input.description_html?.trim() || null,
        description_text: input.description_text?.trim() || null,
      }

      const row = await unwrap(client.from('issue_comments').insert(payload).select(ISSUE_COMMENT_SELECT).single())
      const comment = toIssueComment(row)
      await fireAndForget(
        journalIssueActivity(client, {
          organisationId: input.organisation_id,
          projectId: input.project_id,
          issueId: input.issue_id,
          event: 'comment.added',
          title: 'Added comment',
          description: input.description_text,
          entity: 'issue_comment',
          entityId: comment.id,
        }),
      )
      return comment
    },
  }

  const invalidates = {
    create: (input: IssueCommentInput) => [
      issueKeys.comments(input.organisation_id, input.issue_id),
      issueKeys.activities(input.organisation_id, input.issue_id),
    ],
  }

  return { keys, fetch, mutations, invalidates }
}