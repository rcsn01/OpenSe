import { act } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  useFavoritesMock,
  useAddFavoriteMock,
  useRemoveFavoriteMock,
  toastSuccessMock,
  toastErrorMock,
} = vi.hoisted(() => ({
  useFavoritesMock: vi.fn(),
  useAddFavoriteMock: vi.fn(),
  useRemoveFavoriteMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}))

vi.mock('../../../../hooks/queries/usePersonal', () => ({
  useFavorites: useFavoritesMock,
  useAddFavorite: useAddFavoriteMock,
  useRemoveFavorite: useRemoveFavoriteMock,
}))

vi.mock('sonner', () => ({ toast: { success: toastSuccessMock, error: toastErrorMock } }))

import { useFavoritesConcern } from '../concerns/favoritesConcern'
import { ORG, makeFavorite, makeIssue, renderIssueDetailHook } from './issueDetailTestUtils'

const issue = makeIssue()
const profileId = 'profile-1'
const addMutation = vi.fn()
const removeMutation = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  addMutation.mockResolvedValue({ id: 'created-favorite' })
  removeMutation.mockResolvedValue({ id: 'removed-favorite' })
  useFavoritesMock.mockReturnValue({ data: [] })
  useAddFavoriteMock.mockReturnValue({ mutateAsync: addMutation, isPending: false })
  useRemoveFavoriteMock.mockReturnValue({ mutateAsync: removeMutation, isPending: false })
})

describe('useFavoritesConcern', () => {
  it('does nothing when there is no profile', async () => {
    const { result } = renderIssueDetailHook(() => useFavoritesConcern(issue, ORG, null))

    await act(async () => result.current.toggle())

    expect(addMutation).not.toHaveBeenCalled()
    expect(removeMutation).not.toHaveBeenCalled()
  })

  it('adds an issue favorite with the personal metadata payload', async () => {
    const { result } = renderIssueDetailHook(() => useFavoritesConcern(issue, ORG, profileId))

    await act(async () => result.current.toggle())

    expect(useFavoritesMock).toHaveBeenCalledWith(ORG, profileId)
    expect(addMutation).toHaveBeenCalledWith({
      organisationId: ORG,
      profileId,
      kind: 'issue',
      projectId: issue.project_id,
      issueId: issue.id,
      title: issue.title,
      description: issue.description_text,
      status: issue.priority,
      route: `/projects/${issue.project_id}/issues/${issue.id}`,
      identifier: 'KB-1',
    })
    expect(toastSuccessMock).toHaveBeenCalledWith('Added favorite')
  })

  it('only matches favorites for this issue and removes by row id', async () => {
    const unrelatedFavorite = makeFavorite('other-kind', { name: 'project' })
    const otherIssueFavorite = makeFavorite('other-issue', { issue_id: 'issue-2' })
    const currentFavorite = makeFavorite('current-favorite')
    useFavoritesMock.mockReturnValue({ data: [unrelatedFavorite, otherIssueFavorite, currentFavorite] })
    const { result } = renderIssueDetailHook(() => useFavoritesConcern(issue, ORG, profileId))

    expect(result.current.currentFavorite).toEqual(currentFavorite)
    await act(async () => result.current.toggle())

    expect(removeMutation).toHaveBeenCalledWith({ organisationId: ORG, favoriteId: currentFavorite.id })
    expect(toastSuccessMock).toHaveBeenCalledWith('Removed favorite')
  })

  it('uses the favorite fallback for a non-Error rejection', async () => {
    addMutation.mockRejectedValueOnce('offline')
    const { result } = renderIssueDetailHook(() => useFavoritesConcern(issue, ORG, profileId))

    await act(async () => result.current.toggle())

    expect(toastErrorMock).toHaveBeenCalledWith('Failed to update favorite')
  })
})
