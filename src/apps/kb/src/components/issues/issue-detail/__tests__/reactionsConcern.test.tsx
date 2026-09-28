import { act } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  useIssueReactionsMock,
  useCommentReactionsMock,
  useAddIssueReactionMock,
  useRemoveIssueReactionMock,
  useAddCommentReactionMock,
  useRemoveCommentReactionMock,
  toastSuccessMock,
  toastErrorMock,
} = vi.hoisted(() => ({
  useIssueReactionsMock: vi.fn(),
  useCommentReactionsMock: vi.fn(),
  useAddIssueReactionMock: vi.fn(),
  useRemoveIssueReactionMock: vi.fn(),
  useAddCommentReactionMock: vi.fn(),
  useRemoveCommentReactionMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}))

vi.mock('../../../../hooks/queries/issues/reactions', () => ({
  useIssueReactions: useIssueReactionsMock,
  useCommentReactions: useCommentReactionsMock,
  useAddIssueReaction: useAddIssueReactionMock,
  useRemoveIssueReaction: useRemoveIssueReactionMock,
  useAddCommentReaction: useAddCommentReactionMock,
  useRemoveCommentReaction: useRemoveCommentReactionMock,
}))

vi.mock('sonner', () => ({ toast: { success: toastSuccessMock, error: toastErrorMock } }))

import { useCommentReactionsConcern, useIssueReactionsConcern } from '../concerns/reactionsConcern'
import {
  ORG,
  makeCommentReaction,
  makeIssue,
  renderIssueDetailHook,
} from './issueDetailTestUtils'

const issue = makeIssue()
const profileId = 'profile-1'
const addIssueMutation = vi.fn()
const removeIssueMutation = vi.fn()
const addCommentMutation = vi.fn()
const removeCommentMutation = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  addIssueMutation.mockResolvedValue({ id: 'created-reaction' })
  removeIssueMutation.mockResolvedValue({ id: 'removed-reaction' })
  addCommentMutation.mockResolvedValue({ id: 'created-comment-reaction' })
  removeCommentMutation.mockResolvedValue({ id: 'removed-comment-reaction' })
  useIssueReactionsMock.mockReturnValue({ data: [] })
  useCommentReactionsMock.mockReturnValue({ data: [] })
  useAddIssueReactionMock.mockReturnValue({ mutateAsync: addIssueMutation, isPending: false })
  useRemoveIssueReactionMock.mockReturnValue({ mutateAsync: removeIssueMutation, isPending: false })
  useAddCommentReactionMock.mockReturnValue({ mutateAsync: addCommentMutation, isPending: false })
  useRemoveCommentReactionMock.mockReturnValue({ mutateAsync: removeCommentMutation, isPending: false })
})

describe('useIssueReactionsConcern', () => {
  it('adds and removes issue reactions without success toasts', async () => {
    const { result } = renderIssueDetailHook(() => useIssueReactionsConcern(issue, ORG, profileId))

    await act(async () => result.current.toggle('🚀', null))
    await act(async () => result.current.toggle('🚀', 'reaction-1'))

    expect(addIssueMutation).toHaveBeenCalledWith({
      organisationId: ORG,
      projectId: issue.project_id,
      issueId: issue.id,
      profileId,
      name: '🚀',
    })
    expect(removeIssueMutation).toHaveBeenCalledWith({ organisationId: ORG, issueId: issue.id, reactionId: 'reaction-1' })
    expect(toastSuccessMock).not.toHaveBeenCalled()
    expect(toastErrorMock).not.toHaveBeenCalled()
  })

  it('does not mutate when the profile is unavailable', async () => {
    const { result } = renderIssueDetailHook(() => useIssueReactionsConcern(issue, ORG, null))

    await act(async () => result.current.toggle('👍', null))

    expect(addIssueMutation).not.toHaveBeenCalled()
    expect(removeIssueMutation).not.toHaveBeenCalled()
  })

  it('uses the reaction fallback for a non-Error rejection', async () => {
    addIssueMutation.mockRejectedValueOnce('offline')
    const { result } = renderIssueDetailHook(() => useIssueReactionsConcern(issue, ORG, profileId))

    await act(async () => result.current.toggle('👍', null))

    expect(toastErrorMock).toHaveBeenCalledWith('Failed to update reaction')
  })
})

describe('useCommentReactionsConcern', () => {
  it('filters reactions by comment and preserves the add/remove payloads without success toasts', async () => {
    const commentReaction = makeCommentReaction('comment-reaction-1', profileId, '❤️', 'comment-1')
    const otherCommentReaction = makeCommentReaction('comment-reaction-2', 'profile-2', '👍', 'comment-2')
    useCommentReactionsMock.mockReturnValue({ data: [commentReaction, otherCommentReaction] })
    const { result } = renderIssueDetailHook(() => useCommentReactionsConcern(issue, ORG, profileId))

    expect(result.current.forComment('comment-1')).toEqual([commentReaction])
    await act(async () => result.current.toggle('comment-1', '🚀', null))
    await act(async () => result.current.toggle('comment-1', '❤️', commentReaction.id))

    expect(addCommentMutation).toHaveBeenCalledWith({
      organisationId: ORG,
      projectId: issue.project_id,
      issueId: issue.id,
      commentId: 'comment-1',
      profileId,
      name: '🚀',
    })
    expect(removeCommentMutation).toHaveBeenCalledWith({
      organisationId: ORG,
      issueId: issue.id,
      reactionId: commentReaction.id,
    })
    expect(toastSuccessMock).not.toHaveBeenCalled()
    expect(toastErrorMock).not.toHaveBeenCalled()
  })

  it('does not mutate when the profile is unavailable', async () => {
    const { result } = renderIssueDetailHook(() => useCommentReactionsConcern(issue, ORG, null))

    await act(async () => result.current.toggle('comment-1', '👍', null))

    expect(addCommentMutation).not.toHaveBeenCalled()
    expect(removeCommentMutation).not.toHaveBeenCalled()
  })

  it('uses the comment-reaction fallback for a non-Error rejection', async () => {
    addCommentMutation.mockRejectedValueOnce('offline')
    const { result } = renderIssueDetailHook(() => useCommentReactionsConcern(issue, ORG, profileId))

    await act(async () => result.current.toggle('comment-1', '👍', null))

    expect(toastErrorMock).toHaveBeenCalledWith('Failed to update comment reaction')
  })
})
