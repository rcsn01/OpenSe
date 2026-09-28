import { act, renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { useIssueStatesMock, useUpdateIssueMock, toastSuccessMock, toastErrorMock } = vi.hoisted(() => ({
  useIssueStatesMock: vi.fn(),
  useUpdateIssueMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}))

vi.mock('../../../../hooks/queries/issues/states', () => ({ useIssueStates: useIssueStatesMock }))
vi.mock('../../../../hooks/queries/issues/issue', () => ({ useUpdateIssue: useUpdateIssueMock }))
vi.mock('sonner', () => ({ toast: { success: toastSuccessMock, error: toastErrorMock } }))

import { IssueDraftProvider, useIssueDraft } from '../draft'
import { ORG, issueDetailWrapper, makeIssue, makeState } from './issueDetailTestUtils'

const issue = makeIssue()
const updateMutation = vi.fn()

const renderDraftHook = (draftIssue = issue) => {
  const { wrapper: QueryWrapper } = issueDetailWrapper()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryWrapper>
      <IssueDraftProvider issue={draftIssue} organisationId={ORG}>
        {children}
      </IssueDraftProvider>
    </QueryWrapper>
  )
  return renderHook(() => useIssueDraft(), { wrapper })
}

beforeEach(() => {
  vi.clearAllMocks()
  updateMutation.mockResolvedValue({ id: issue.id })
  useIssueStatesMock.mockReturnValue({ data: [] })
  useUpdateIssueMock.mockReturnValue({ mutateAsync: updateMutation, isPending: false })
})

describe('IssueDraftProvider', () => {
  it('saves the full issue update payload from its draft fields', async () => {
    useIssueStatesMock.mockReturnValue({ data: [makeState('done', 'completed')] })
    const { result } = renderDraftHook()
    const description = { json: { type: 'doc' }, html: '<p>Draft text</p>', text: 'Draft text' }
    act(() => {
      result.current.setTitle('Updated issue')
      result.current.setPriority('high')
      result.current.setStateId('started')
      result.current.setTeamId('team-1')
      result.current.setEstimatePointId('estimate-1')
      result.current.setDescription(description)
    })

    let succeeded: boolean | undefined
    await act(async () => { succeeded = await result.current.save() })

    expect(updateMutation).toHaveBeenCalledWith({
      id: issue.id,
      organisation_id: ORG,
      title: 'Updated issue',
      priority: 'high',
      state_id: 'started',
      team_id: 'team-1',
      estimate_point_id: 'estimate-1',
      description_json: description.json,
      description_html: description.html,
      description_text: description.text,
    })
    expect(succeeded).toBe(true)
    expect(toastSuccessMock).toHaveBeenCalledWith('Issue updated')
  })

  it('does not save a blank title', async () => {
    const { result } = renderDraftHook()
    act(() => result.current.setTitle('   '))

    await act(async () => result.current.save())

    expect(updateMutation).not.toHaveBeenCalled()
    expect(toastSuccessMock).not.toHaveBeenCalled()
  })

  it('guards mark-complete when no completed state is configured', async () => {
    const { result } = renderDraftHook()

    await act(async () => result.current.markComplete())

    expect(updateMutation).not.toHaveBeenCalled()
    expect(toastErrorMock).toHaveBeenCalledWith('No completed state is configured for this project')
  })

  it('marks complete with the minimal payload and syncs the draft state only on success', async () => {
    useIssueStatesMock.mockReturnValue({ data: [makeState('done', 'completed')] })
    const { result } = renderDraftHook()

    await act(async () => result.current.markComplete())

    expect(updateMutation).toHaveBeenCalledWith({ id: issue.id, organisation_id: ORG, state_id: 'done' })
    expect(result.current.stateId).toBe('done')
    expect(result.current.isComplete).toBe(true)
    expect(toastSuccessMock).toHaveBeenCalledWith('Task marked complete')
  })

  it('keeps the draft state unchanged when mark-complete fails', async () => {
    updateMutation.mockRejectedValueOnce(new Error('Update rejected'))
    useIssueStatesMock.mockReturnValue({ data: [makeState('done', 'completed')] })
    const { result } = renderDraftHook(makeIssue({ state_id: 'started' }))

    await act(async () => result.current.markComplete())

    expect(result.current.stateId).toBe('started')
    expect(toastErrorMock).toHaveBeenCalledWith('Update rejected')
  })

  it('initializes draft fields once per mount rather than resetting on issue updates', () => {
    let renderedIssue = issue
    const { wrapper: QueryWrapper } = issueDetailWrapper()
    const wrapper = ({ children }: { children: ReactNode }) => (
      <QueryWrapper>
        <IssueDraftProvider issue={renderedIssue} organisationId={ORG}>
          {children}
        </IssueDraftProvider>
      </QueryWrapper>
    )
    const { result, rerender } = renderHook(() => useIssueDraft(), { wrapper })
    act(() => result.current.setTitle('Locally edited'))

    renderedIssue = makeIssue({ title: 'Updated from server' })
    rerender()

    expect(result.current.title).toBe('Locally edited')
  })
})
