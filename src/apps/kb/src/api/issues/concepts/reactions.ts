// Reactions on issues and on comments (plan §4: reactions concept).
import type { CommentReaction, IssueReaction } from '../../../types'
import type { KbClient, KbRow } from '../../client'
import { issueKeys } from '../kbKeys'
import { fireAndForget, journalIssueActivity, liveRows, scoped, softDelete, unwrap } from '../../runtime'

export const ISSUE_REACTION_SELECT = `
  id,
  organisation_id,
  project_id,
  issue_id,
  profile_id,
  name,
  created_by,
  created_at,
  updated_at,
  deleted_at
`

export const COMMENT_REACTION_SELECT = `
  id,
  organisation_id,
  project_id,
  issue_id,
  comment_id,
  profile_id,
  name,
  created_by,
  created_at,
  updated_at,
  deleted_at
`

export interface AddIssueReactionInput {
  organisationId: string
  projectId: string
  issueId: string
  profileId: string
  name: string
}

export interface RemoveIssueReactionInput {
  organisationId: string
  issueId: string
  reactionId: string
}

export interface AddCommentReactionInput {
  organisationId: string
  projectId: string
  issueId: string
  commentId: string
  profileId: string
  name: string
}

export interface RemoveCommentReactionInput {
  organisationId: string
  issueId: string
  reactionId: string
}

const toIssueReaction = (row: KbRow): IssueReaction => row as unknown as IssueReaction
const toCommentReaction = (row: KbRow): CommentReaction => row as unknown as CommentReaction

export const createReactionsModule = (client: KbClient) => {
  const keys = {
    forIssue: issueKeys.reactions,
    forComments: issueKeys.commentReactions,
  }

  const fetch = {
    forIssue: async (organisationId: string, issueId: string): Promise<IssueReaction[]> => {
      const rows = await unwrap(
        liveRows(
          scoped(client.from('issue_reactions').select(ISSUE_REACTION_SELECT), organisationId).eq('issue_id', issueId),
        ).order('created_at', { ascending: true }),
      )
      return (rows ?? []).map(toIssueReaction)
    },
    forComments: async (organisationId: string, issueId: string): Promise<CommentReaction[]> => {
      const rows = await unwrap(
        liveRows(
          scoped(client.from('comment_reactions').select(COMMENT_REACTION_SELECT), organisationId).eq('issue_id', issueId),
        ).order('created_at', { ascending: true }),
      )
      return (rows ?? []).map(toCommentReaction)
    },
  }

  const mutations = {
    add: async (input: AddIssueReactionInput): Promise<IssueReaction> => {
      const row = await unwrap(
        client
          .from('issue_reactions')
          .insert({
            organisation_id: input.organisationId,
            project_id: input.projectId,
            issue_id: input.issueId,
            profile_id: input.profileId,
            name: input.name,
            status: 'active',
          })
          .select(ISSUE_REACTION_SELECT)
          .single(),
      )
      const reaction = toIssueReaction(row)
      await fireAndForget(
        journalIssueActivity(client, {
          organisationId: input.organisationId,
          projectId: input.projectId,
          issueId: input.issueId,
          event: 'reaction.added',
          title: `Reacted ${input.name}`,
          entity: 'issue_reaction',
          entityId: reaction.id,
          current: { profile_id: input.profileId, name: input.name },
        }),
      )
      return reaction
    },

    remove: async (input: RemoveIssueReactionInput): Promise<void> => {
      const { data } = await scoped(
        client.from('issue_reactions').select(ISSUE_REACTION_SELECT),
        input.organisationId,
      )
        .eq('id', input.reactionId)
        .maybeSingle()
      const reaction = data ? toIssueReaction(data) : null

      await softDelete(client, 'issue_reactions', input.organisationId, input.reactionId)

      if (reaction?.project_id && reaction.issue_id) {
        await fireAndForget(
          journalIssueActivity(client, {
            organisationId: input.organisationId,
            projectId: reaction.project_id,
            issueId: reaction.issue_id,
            event: 'reaction.removed',
            title: `Removed reaction ${reaction.name ?? ''}`.trim(),
            entity: 'issue_reaction',
            entityId: input.reactionId,
            previous: { profile_id: reaction.profile_id, name: reaction.name },
          }),
        )
      }
    },

    addComment: async (input: AddCommentReactionInput): Promise<CommentReaction> => {
      const row = await unwrap(
        client
          .from('comment_reactions')
          .insert({
            organisation_id: input.organisationId,
            project_id: input.projectId,
            issue_id: input.issueId,
            comment_id: input.commentId,
            profile_id: input.profileId,
            name: input.name,
            status: 'active',
          })
          .select(COMMENT_REACTION_SELECT)
          .single(),
      )
      const reaction = toCommentReaction(row)
      await fireAndForget(
        journalIssueActivity(client, {
          organisationId: input.organisationId,
          projectId: input.projectId,
          issueId: input.issueId,
          event: 'comment.reaction_added',
          title: `Reacted ${input.name} to comment`,
          entity: 'comment_reaction',
          entityId: reaction.id,
          current: { comment_id: input.commentId, profile_id: input.profileId, name: input.name },
        }),
      )
      return reaction
    },

    removeComment: async (input: RemoveCommentReactionInput): Promise<void> => {
      const { data } = await scoped(
        client.from('comment_reactions').select(COMMENT_REACTION_SELECT),
        input.organisationId,
      )
        .eq('id', input.reactionId)
        .maybeSingle()
      const reaction = data ? toCommentReaction(data) : null

      await softDelete(client, 'comment_reactions', input.organisationId, input.reactionId)

      if (reaction?.project_id && reaction.issue_id) {
        await fireAndForget(
          journalIssueActivity(client, {
            organisationId: input.organisationId,
            projectId: reaction.project_id,
            issueId: reaction.issue_id,
            event: 'comment.reaction_removed',
            title: `Removed comment reaction ${reaction.name ?? ''}`.trim(),
            entity: 'comment_reaction',
            entityId: input.reactionId,
            previous: { comment_id: reaction.comment_id, profile_id: reaction.profile_id, name: reaction.name },
          }),
        )
      }
    },
  }

  const invalidates = {
    add: (input: AddIssueReactionInput) => [
      issueKeys.reactions(input.organisationId, input.issueId),
      issueKeys.activities(input.organisationId, input.issueId),
    ],
    remove: (input: RemoveIssueReactionInput) => [
      issueKeys.reactions(input.organisationId, input.issueId),
      issueKeys.activities(input.organisationId, input.issueId),
    ],
    addComment: (input: AddCommentReactionInput) => [
      issueKeys.commentReactions(input.organisationId, input.issueId),
      issueKeys.activities(input.organisationId, input.issueId),
    ],
    removeComment: (input: RemoveCommentReactionInput) => [
      issueKeys.commentReactions(input.organisationId, input.issueId),
      issueKeys.activities(input.organisationId, input.issueId),
    ],
  }

  return { keys, fetch, mutations, invalidates }
}