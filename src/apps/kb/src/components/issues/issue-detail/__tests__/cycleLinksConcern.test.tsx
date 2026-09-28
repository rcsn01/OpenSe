import { act } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  useAddIssueCycleLinkMock,
  useCyclesMock,
  useIssueCycleLinksMock,
  useRemoveIssueCycleLinkMock,
  toastSuccessMock,
  toastErrorMock,
} = vi.hoisted(() => ({
  useAddIssueCycleLinkMock: vi.fn(),
  useCyclesMock: vi.fn(),
  useIssueCycleLinksMock: vi.fn(),
  useRemoveIssueCycleLinkMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}))

vi.mock('../../../../hooks/queries/usePlanning', () => ({
  useAddIssueCycleLink: useAddIssueCycleLinkMock,
  useCycles: useCyclesMock,
  useIssueCycleLinks: useIssueCycleLinksMock,
  useRemoveIssueCycleLink: useRemoveIssueCycleLinkMock,
}))

vi.mock('sonner', () => ({ toast: { success: toastSuccessMock, error: toastErrorMock } }))

import { useCycleLinksConcern } from '../concerns/cycleLinksConcern'
import {
  ORG,
  makeCycle,
  makeCycleLink,
  makeIssue,
  renderIssueDetailHook,
} from './issueDetailTestUtils'

const issue = makeIssue()
const linkedCycle = makeCycle('cycle-1')
const availableCycle = makeCycle('cycle-2')
const cycleLink = makeCycleLink('cycle-link-1', linkedCycle.id, linkedCycle)
const addMutation = vi.fn()
const removeMutation = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  addMutation.mockResolvedValue({ id: 'created-link' })
  removeMutation.mockResolvedValue({ id: 'removed-link' })
  useIssueCycleLinksMock.mockReturnValue({ data: [cycleLink] })
  useCyclesMock.mockReturnValue({ data: [linkedCycle, availableCycle] })
  useAddIssueCycleLinkMock.mockReturnValue({ mutateAsync: addMutation, isPending: false })
  useRemoveIssueCycleLinkMock.mockReturnValue({ mutateAsync: removeMutation, isPending: false })
})

describe('useCycleLinksConcern', () => {
  it('filters linked cycles and exposes the labels used by the sidebar group', () => {
    const { result } = renderIssueDetailHook(() => useCycleLinksConcern(issue, ORG))

    expect(result.current.items).toEqual([cycleLink])
    expect(result.current.available).toEqual([availableCycle])
    expect(result.current.labeledItems).toEqual([{ id: cycleLink.id, label: linkedCycle.name }])
    expect(result.current.labeledOptions).toEqual([{ value: availableCycle.id, label: availableCycle.name }])
  })

  it('guards an empty selection without mutating or toasting', async () => {
    const { result } = renderIssueDetailHook(() => useCycleLinksConcern(issue, ORG))

    await act(async () => result.current.addSelected())

    expect(addMutation).not.toHaveBeenCalled()
    expect(toastSuccessMock).not.toHaveBeenCalled()
    expect(toastErrorMock).not.toHaveBeenCalled()
  })

  it('sends the original add payload, toasts, and resets selection only after success', async () => {
    const { result } = renderIssueDetailHook(() => useCycleLinksConcern(issue, ORG))
    act(() => result.current.setSelectedId(availableCycle.id))

    await act(async () => result.current.addSelected())

    expect(addMutation).toHaveBeenCalledWith({
      organisationId: ORG,
      projectId: issue.project_id,
      issueId: issue.id,
      cycleId: availableCycle.id,
    })
    expect(toastSuccessMock).toHaveBeenCalledWith('Cycle added')
    expect(result.current.selectedId).toBe('')
  })

  it('keeps selection on add failure and uses the server Error message', async () => {
    addMutation.mockRejectedValueOnce(new Error('Cycle insert rejected'))
    const { result } = renderIssueDetailHook(() => useCycleLinksConcern(issue, ORG))
    act(() => result.current.setSelectedId(availableCycle.id))

    await act(async () => result.current.addSelected())

    expect(result.current.selectedId).toBe(availableCycle.id)
    expect(toastErrorMock).toHaveBeenCalledWith('Cycle insert rejected')
    expect(toastSuccessMock).not.toHaveBeenCalled()
  })

  it('removes by link id using the original payload and success toast', async () => {
    const { result } = renderIssueDetailHook(() => useCycleLinksConcern(issue, ORG))

    await act(async () => result.current.removeItem(cycleLink.id))

    expect(removeMutation).toHaveBeenCalledWith({ organisationId: ORG, linkId: cycleLink.id })
    expect(toastSuccessMock).toHaveBeenCalledWith('Cycle removed')
  })
})
