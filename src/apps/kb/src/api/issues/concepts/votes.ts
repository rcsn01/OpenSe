// Issue votes (plan §4: votes concept).
import type { IssueVote } from '../../../types'
import type { KbClient, KbRow } from '../../client'
import { issueKeys } from '../kbKeys'
import { fireAndForget, journalIssueActivity, liveRows, scoped, softDelete, unwrap } from '../../runtime'

export const ISSUE_VOTE_SELECT = `
  id,
  organisation_id,
  project_id,
  issue_id,
  profile_id,
  created_by,
  created_at,
  updated_at,
  deleted_at
`

export interface VoteForIssueInput {
  organisationId: string
  projectId: string
  issueId: string
  profileId: string
}

export interface RemoveIssueVoteInput {
  organisationId: string
  issueId: string
  voteId: string
}

const toIssueVote = (row: KbRow): IssueVote => row as unknown as IssueVote

export const createVotesModule = (client: KbClient) => {
  const keys = {
    forIssue: issueKeys.votes,
  }

  const fetch = {
    forIssue: async (organisationId: string, issueId: string): Promise<IssueVote[]> => {
      const rows = await unwrap(
        liveRows(
          scoped(client.from('issue_votes').select(ISSUE_VOTE_SELECT), organisationId).eq('issue_id', issueId),
        ).order('created_at', { ascending: true }),
      )
      return (rows ?? []).map(toIssueVote)
    },
  }

  const mutations = {
    vote: async (input: VoteForIssueInput): Promise<IssueVote> => {
      const row = await unwrap(
        client
          .from('issue_votes')
          .insert({
            organisation_id: input.organisationId,
            project_id: input.projectId,
            issue_id: input.issueId,
            profile_id: input.profileId,
            status: 'active',
          })
          .select(ISSUE_VOTE_SELECT)
          .single(),
      )
      const vote = toIssueVote(row)
      await fireAndForget(
        journalIssueActivity(client, {
          organisationId: input.organisationId,
          projectId: input.projectId,
          issueId: input.issueId,
          event: 'vote.added',
          title: 'Voted for issue',
          entity: 'issue_vote',
          entityId: vote.id,
          current: { profile_id: input.profileId },
        }),
      )
      return vote
    },

    remove: async (input: RemoveIssueVoteInput): Promise<void> => {
      const { data } = await scoped(client.from('issue_votes').select(ISSUE_VOTE_SELECT), input.organisationId)
        .eq('id', input.voteId)
        .maybeSingle()
      const vote = data ? toIssueVote(data) : null

      await softDelete(client, 'issue_votes', input.organisationId, input.voteId)

      if (vote?.project_id && vote.issue_id) {
        await fireAndForget(
          journalIssueActivity(client, {
            organisationId: input.organisationId,
            projectId: vote.project_id,
            issueId: vote.issue_id,
            event: 'vote.removed',
            title: 'Removed vote',
            entity: 'issue_vote',
            entityId: input.voteId,
            previous: { profile_id: vote.profile_id },
          }),
        )
      }
    },
  }

  const invalidates = {
    vote: (input: VoteForIssueInput) => [
      issueKeys.votes(input.organisationId, input.issueId),
      issueKeys.activities(input.organisationId, input.issueId),
    ],
    remove: (input: RemoveIssueVoteInput) => [
      issueKeys.votes(input.organisationId, input.issueId),
      issueKeys.activities(input.organisationId, input.issueId),
    ],
  }

  return { keys, fetch, mutations, invalidates }
}