import {
  useAddCommentReaction,
  useAddIssueReaction,
  useCommentReactions,
  useIssueReactions,
  useRemoveCommentReaction,
  useRemoveIssueReaction,
} from '../../../../hooks/queries/issues/reactions'
import type { Issue } from '../../../../types'
import { runIssueCommand } from '../commands'

export const useIssueReactionsConcern = (issue: Issue, organisationId: string, profileId: string | null) => {
  const { data: reactions = [] } = useIssueReactions(organisationId, issue.id)
  const addIssueReaction = useAddIssueReaction()
  const removeIssueReaction = useRemoveIssueReaction()

  const toggle = (name: string, existingReactionId: string | null) => {
    if (!profileId) return
    if (existingReactionId) {
      return runIssueCommand(
        removeIssueReaction.mutateAsync({ organisationId, issueId: issue.id, reactionId: existingReactionId }),
        { error: 'Failed to update reaction' },
      )
    }
    return runIssueCommand(
      addIssueReaction.mutateAsync({ organisationId, projectId: issue.project_id, issueId: issue.id, profileId, name }),
      { error: 'Failed to update reaction' },
    )
  }

  return {
    reactions,
    toggle,
    pending: addIssueReaction.isPending || removeIssueReaction.isPending,
  }
}

export const useCommentReactionsConcern = (issue: Issue, organisationId: string, profileId: string | null) => {
  const { data: commentReactions = [] } = useCommentReactions(organisationId, issue.id)
  const addCommentReaction = useAddCommentReaction()
  const removeCommentReaction = useRemoveCommentReaction()
  const forComment = (commentId: string) => commentReactions.filter((reaction) => reaction.comment_id === commentId)

  const toggle = (commentId: string, name: string, existingReactionId: string | null) => {
    if (!profileId) return
    if (existingReactionId) {
      return runIssueCommand(
        removeCommentReaction.mutateAsync({ organisationId, issueId: issue.id, reactionId: existingReactionId }),
        { error: 'Failed to update comment reaction' },
      )
    }
    return runIssueCommand(
      addCommentReaction.mutateAsync({
        organisationId,
        projectId: issue.project_id,
        issueId: issue.id,
        commentId,
        profileId,
        name,
      }),
      { error: 'Failed to update comment reaction' },
    )
  }

  return {
    commentReactions,
    forComment,
    toggle,
    pending: addCommentReaction.isPending || removeCommentReaction.isPending,
  }
}
