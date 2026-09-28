import { act } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { useIssueCommentsMock, useCreateIssueCommentMock, toastSuccessMock, toastErrorMock } = vi.hoisted(() => ({
  useIssueCommentsMock: vi.fn(),
  useCreateIssueCommentMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}))

vi.mock('../../../../hooks/queries/issues/comments', () => ({
  useIssueComments: useIssueCommentsMock,
  useCreateIssueComment: useCreateIssueCommentMock,
}))
vi.mock('sonner', () => ({ toast: { success: toastSuccessMock, error: toastErrorMock } }))

import { useCommentsConcern } from '../concerns/commentsConcern'
import { ORG, makeComment, makeIssue, renderIssueDetailHook } from './issueDetailTestUtils'

const issue = makeIssue()
const createMutation = vi.fn()
const renderCommentsConcern = () => renderIssueDetailHook(() => useCommentsConcern(issue, ORG))

beforeEach(() => {
  vi.clearAllMocks()
  createMutation.mockResolvedValue({ id: 'comment-2' })
  useIssueCommentsMock.mockReturnValue({ data: [], isLoading: false })
  useCreateIssueCommentMock.mockReturnValue({ mutateAsync: createMutation, isPending: false })
})

describe('useCommentsConcern', () => {
  it('exposes the issue comments and loading state', () => {
    const comments = [makeComment('comment-1')]
    useIssueCommentsMock.mockReturnValue({ data: comments, isLoading: true })
    const { result } = renderCommentsConcern()

    expect(result.current.comments).toBe(comments)
    expect(result.current.commentsLoading).toBe(true)
  })

  it('does not submit an empty comment', async () => {
    const { result } = renderCommentsConcern()
    act(() => result.current.setComment({ json: { type: 'doc' }, html: '<p>  </p>', text: '  ' }))

    await act(async () => result.current.submit())

    expect(createMutation).not.toHaveBeenCalled()
    expect(toastSuccessMock).not.toHaveBeenCalled()
  })

  it('submits the rich-text payload and resets the composer after success', async () => {
    const { result } = renderCommentsConcern()
    const comment = { json: { type: 'doc' }, html: '<p>New comment</p>', text: 'New comment' }
    act(() => result.current.setComment(comment))

    await act(async () => result.current.submit())

    expect(createMutation).toHaveBeenCalledWith({
      organisation_id: ORG,
      project_id: issue.project_id,
      issue_id: issue.id,
      description_json: comment.json,
      description_html: comment.html,
      description_text: comment.text,
    })
    expect(result.current.comment).toBeNull()
    expect(result.current.editorKey).toBe(1)
    expect(toastSuccessMock).toHaveBeenCalledWith('Comment added')
  })

  it('retains the composer content and key when submission fails', async () => {
    createMutation.mockRejectedValueOnce(new Error('Comment rejected'))
    const { result } = renderCommentsConcern()
    const comment = { json: { type: 'doc' }, html: '<p>Keep this</p>', text: 'Keep this' }
    act(() => result.current.setComment(comment))

    await act(async () => result.current.submit())

    expect(result.current.comment).toBe(comment)
    expect(result.current.editorKey).toBe(0)
    expect(toastErrorMock).toHaveBeenCalledWith('Comment rejected')
  })

  it('uses the comment fallback for non-Error failures', async () => {
    createMutation.mockRejectedValueOnce('offline')
    const { result } = renderCommentsConcern()
    act(() => result.current.setComment({ json: { type: 'doc' }, html: '<p>Try again</p>', text: 'Try again' }))

    await act(async () => result.current.submit())

    expect(toastErrorMock).toHaveBeenCalledWith('Failed to add comment')
  })
})
