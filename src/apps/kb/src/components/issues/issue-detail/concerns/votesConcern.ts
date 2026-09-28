import {
  useIssueVotes,
  useRemoveIssueVote,
  useVoteForIssue,
} from '../../../../hooks/queries/issues/votes'
import type { Issue } from '../../../../types'
import { runIssueCommand } from '../commands'

export const useVotesConcern = (issue: Issue, organisationId: string, profileId: string | null) => {
  const { data: votes = [] } = useIssueVotes(organisationId, issue.id)
  const voteForIssue = useVoteForIssue()
  const removeIssueVote = useRemoveIssueVote()
  const currentVote = votes.find((vote) => vote.profile_id === profileId)

  const toggle = () => {
    if (!profileId) return
    if (currentVote) {
      return runIssueCommand(
        removeIssueVote.mutateAsync({ organisationId, issueId: issue.id, voteId: currentVote.id }),
        { success: 'Vote removed', error: 'Failed to update vote' },
      )
    }
    return runIssueCommand(
      voteForIssue.mutateAsync({ organisationId, projectId: issue.project_id, issueId: issue.id, profileId }),
      { success: 'Vote added', error: 'Failed to update vote' },
    )
  }

  return {
    votes,
    currentVote,
    toggle,
    pending: voteForIssue.isPending || removeIssueVote.isPending,
  }
}
