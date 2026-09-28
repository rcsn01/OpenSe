import { act } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  useIssueVotesMock,
  useVoteForIssueMock,
  useRemoveIssueVoteMock,
  toastSuccessMock,
  toastErrorMock,
} = vi.hoisted(() => ({
  useIssueVotesMock: vi.fn(),
  useVoteForIssueMock: vi.fn(),
  useRemoveIssueVoteMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}))

vi.mock('../../../../hooks/queries/issues/votes', () => ({
  useIssueVotes: useIssueVotesMock,
  useVoteForIssue: useVoteForIssueMock,
  useRemoveIssueVote: useRemoveIssueVoteMock,
}))

vi.mock('sonner', () => ({ toast: { success: toastSuccessMock, error: toastErrorMock } }))

import { useVotesConcern } from '../concerns/votesConcern'
import { ORG, makeIssue, makeVote, renderIssueDetailHook } from './issueDetailTestUtils'

const issue = makeIssue()
const profileId = 'profile-1'
const vote = makeVote('vote-1', profileId)
const addMutation = vi.fn()
const removeMutation = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  addMutation.mockResolvedValue({ id: 'created-vote' })
  removeMutation.mockResolvedValue({ id: 'removed-vote' })
  useIssueVotesMock.mockReturnValue({ data: [] })
  useVoteForIssueMock.mockReturnValue({ mutateAsync: addMutation, isPending: false })
  useRemoveIssueVoteMock.mockReturnValue({ mutateAsync: removeMutation, isPending: false })
})

describe('useVotesConcern', () => {
  it('does nothing when there is no profile', async () => {
    const { result } = renderIssueDetailHook(() => useVotesConcern(issue, ORG, null))

    await act(async () => result.current.toggle())

    expect(addMutation).not.toHaveBeenCalled()
    expect(removeMutation).not.toHaveBeenCalled()
  })

  it('adds a vote with the original payload when the profile has not voted', async () => {
    const { result } = renderIssueDetailHook(() => useVotesConcern(issue, ORG, profileId))

    await act(async () => result.current.toggle())

    expect(addMutation).toHaveBeenCalledWith({
      organisationId: ORG,
      projectId: issue.project_id,
      issueId: issue.id,
      profileId,
    })
    expect(toastSuccessMock).toHaveBeenCalledWith('Vote added')
  })

  it('removes the current profile vote by row id', async () => {
    useIssueVotesMock.mockReturnValue({ data: [vote] })
    const { result } = renderIssueDetailHook(() => useVotesConcern(issue, ORG, profileId))

    expect(result.current.currentVote).toEqual(vote)
    await act(async () => result.current.toggle())

    expect(removeMutation).toHaveBeenCalledWith({ organisationId: ORG, issueId: issue.id, voteId: vote.id })
    expect(toastSuccessMock).toHaveBeenCalledWith('Vote removed')
  })

  it('uses the vote fallback for a non-Error rejection', async () => {
    addMutation.mockRejectedValueOnce('offline')
    const { result } = renderIssueDetailHook(() => useVotesConcern(issue, ORG, profileId))

    await act(async () => result.current.toggle())

    expect(toastErrorMock).toHaveBeenCalledWith('Failed to update vote')
  })
})
