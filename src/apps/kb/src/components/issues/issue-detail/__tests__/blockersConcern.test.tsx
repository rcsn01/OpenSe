import { act } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  useIssueBlockersMock,
  useIssuesMock,
  useAddIssueBlockerMock,
  useRemoveIssueBlockerMock,
  toastSuccessMock,
  toastErrorMock,
} = vi.hoisted(() => ({
  useIssueBlockersMock: vi.fn(),
  useIssuesMock: vi.fn(),
  useAddIssueBlockerMock: vi.fn(),
  useRemoveIssueBlockerMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}))

vi.mock('../../../../hooks/queries/issues/blockers', () => ({
  useIssueBlockers: useIssueBlockersMock,
  useAddIssueBlocker: useAddIssueBlockerMock,
  useRemoveIssueBlocker: useRemoveIssueBlockerMock,
}))

vi.mock('../../../../hooks/queries/issues/issue', () => ({ useIssues: useIssuesMock }))
vi.mock('sonner', () => ({ toast: { success: toastSuccessMock, error: toastErrorMock } }))

import { useBlockersConcern } from '../concerns/blockersConcern'
import { ORG, makeBlocker, makeIssue, renderIssueDetailHook } from './issueDetailTestUtils'

const issue = makeIssue()
const linkedIssue = makeIssue({ id: 'linked-issue', sequence_id: 2, title: 'Linked issue' })
const availableIssue = makeIssue({ id: 'available-issue', sequence_id: 3, title: 'Available issue' })
const addMutation = vi.fn()
const removeMutation = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  addMutation.mockResolvedValue({ id: 'created-blocker' })
  removeMutation.mockResolvedValue({ id: 'removed-blocker' })
  useIssueBlockersMock.mockReturnValue({ data: [] })
  useIssuesMock.mockReturnValue({ data: [issue, linkedIssue, availableIssue] })
  useAddIssueBlockerMock.mockReturnValue({ mutateAsync: addMutation, isPending: false })
  useRemoveIssueBlockerMock.mockReturnValue({ mutateAsync: removeMutation, isPending: false })
})

describe('useBlockersConcern', () => {
  it('excludes the current issue and already-linked blocker issues', () => {
    useIssueBlockersMock.mockReturnValue({ data: [makeBlocker('blocker-link', linkedIssue.id, linkedIssue)] })
    const { result } = renderIssueDetailHook(() => useBlockersConcern(issue, ORG))

    expect(result.current.availableIssues).toEqual([availableIssue])
  })

  it('does nothing with an empty selection and adds the selected blocker with the original payload', async () => {
    const { result } = renderIssueDetailHook(() => useBlockersConcern(issue, ORG))

    await act(async () => result.current.addSelected())
    expect(addMutation).not.toHaveBeenCalled()

    act(() => result.current.setSelectedIssueId(availableIssue.id))
    await act(async () => result.current.addSelected())

    expect(addMutation).toHaveBeenCalledWith({
      organisationId: ORG,
      projectId: issue.project_id,
      issueId: issue.id,
      blockerIssueId: availableIssue.id,
    })
    expect(result.current.selectedIssueId).toBe('')
    expect(toastSuccessMock).toHaveBeenCalledWith('Blocker added')
  })

  it('retains the selected issue and reports the fallback on add failure', async () => {
    addMutation.mockRejectedValueOnce('offline')
    const { result } = renderIssueDetailHook(() => useBlockersConcern(issue, ORG))
    act(() => result.current.setSelectedIssueId(availableIssue.id))

    await act(async () => result.current.addSelected())

    expect(result.current.selectedIssueId).toBe(availableIssue.id)
    expect(toastErrorMock).toHaveBeenCalledWith('Failed to add blocker')
  })

  it('removes a blocker by row id', async () => {
    const { result } = renderIssueDetailHook(() => useBlockersConcern(issue, ORG))

    await act(async () => result.current.removeItem('blocker-link'))

    expect(removeMutation).toHaveBeenCalledWith({ organisationId: ORG, issueId: issue.id, blockerId: 'blocker-link' })
    expect(toastSuccessMock).toHaveBeenCalledWith('Blocker removed')
  })

  it('uses the removal fallback for a non-Error rejection', async () => {
    removeMutation.mockRejectedValueOnce('offline')
    const { result } = renderIssueDetailHook(() => useBlockersConcern(issue, ORG))

    await act(async () => result.current.removeItem('blocker-link'))

    expect(toastErrorMock).toHaveBeenCalledWith('Failed to remove blocker')
  })
})
