import { act } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  useAddIssueLabelLinkMock,
  useCreateIssueLabelMock,
  useIssueLabelLinksMock,
  useIssueLabelsMock,
  useRemoveIssueLabelLinkMock,
  toastSuccessMock,
  toastErrorMock,
} = vi.hoisted(() => ({
  useAddIssueLabelLinkMock: vi.fn(),
  useCreateIssueLabelMock: vi.fn(),
  useIssueLabelLinksMock: vi.fn(),
  useIssueLabelsMock: vi.fn(),
  useRemoveIssueLabelLinkMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}))

vi.mock('../../../../hooks/queries/issues/labelLinks', () => ({
  useAddIssueLabelLink: useAddIssueLabelLinkMock,
  useIssueLabelLinks: useIssueLabelLinksMock,
  useRemoveIssueLabelLink: useRemoveIssueLabelLinkMock,
}))

vi.mock('../../../../hooks/queries/issues/labels', () => ({
  useCreateIssueLabel: useCreateIssueLabelMock,
  useIssueLabels: useIssueLabelsMock,
}))

vi.mock('sonner', () => ({ toast: { success: toastSuccessMock, error: toastErrorMock } }))

import { useLabelsConcern } from '../concerns/labelsConcern'
import {
  ORG,
  makeIssue,
  makeLabel,
  makeLabelLink,
  renderIssueDetailHook,
} from './issueDetailTestUtils'

const issue = makeIssue()
const linkedLabel = makeLabel('label-1')
const availableLabel = makeLabel('label-2')
const labelLink = makeLabelLink('label-link-1', linkedLabel.id, linkedLabel)
const createMutation = vi.fn()
const addMutation = vi.fn()
const removeMutation = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  createMutation.mockResolvedValue(makeLabel('label-created'))
  addMutation.mockResolvedValue({ id: 'created-link' })
  removeMutation.mockResolvedValue({ id: 'removed-link' })
  useIssueLabelLinksMock.mockReturnValue({ data: [labelLink] })
  useIssueLabelsMock.mockReturnValue({ data: [linkedLabel, availableLabel] })
  useCreateIssueLabelMock.mockReturnValue({ mutateAsync: createMutation, isPending: false })
  useAddIssueLabelLinkMock.mockReturnValue({ mutateAsync: addMutation, isPending: false })
  useRemoveIssueLabelLinkMock.mockReturnValue({ mutateAsync: removeMutation, isPending: false })
})

describe('useLabelsConcern', () => {
  it('filters linked labels and maps their sidebar display values', () => {
    const { result } = renderIssueDetailHook(() => useLabelsConcern(issue, ORG))

    expect(result.current.items).toEqual([labelLink])
    expect(result.current.available).toEqual([availableLabel])
    expect(result.current.labeledItems).toEqual([{ id: labelLink.id, label: linkedLabel.name }])
    expect(result.current.labeledOptions).toEqual([{ value: availableLabel.id, label: availableLabel.name }])
  })

  it('adds and removes label links through the shared list commands', async () => {
    const { result } = renderIssueDetailHook(() => useLabelsConcern(issue, ORG))
    act(() => result.current.setSelectedId(availableLabel.id))

    await act(async () => result.current.addSelected())
    expect(addMutation).toHaveBeenCalledWith({
      organisationId: ORG,
      projectId: issue.project_id,
      issueId: issue.id,
      labelId: availableLabel.id,
    })
    expect(toastSuccessMock).toHaveBeenCalledWith('Label added')
    expect(result.current.selectedId).toBe('')

    await act(async () => result.current.removeItem(labelLink.id))
    expect(removeMutation).toHaveBeenCalledWith({ organisationId: ORG, issueId: issue.id, linkId: labelLink.id })
    expect(toastSuccessMock).toHaveBeenCalledWith('Label removed')
  })

  it('creates first, links the returned id, and clears the name only after both succeed', async () => {
    const createdLabel = makeLabel('label-created')
    createMutation.mockResolvedValueOnce(createdLabel)
    const { result } = renderIssueDetailHook(() => useLabelsConcern(issue, ORG))
    act(() => {
      result.current.setNewLabelName('  Urgent  ')
      result.current.setNewLabelColor('#ff0000')
    })

    await act(async () => result.current.createAndLink())

    expect(createMutation).toHaveBeenCalledWith({
      organisation_id: ORG,
      project_id: issue.project_id,
      name: '  Urgent  ',
      color: '#ff0000',
    })
    expect(addMutation).toHaveBeenCalledWith({
      organisationId: ORG,
      projectId: issue.project_id,
      issueId: issue.id,
      labelId: createdLabel.id,
    })
    expect(createMutation.mock.invocationCallOrder[0]).toBeLessThan(addMutation.mock.invocationCallOrder[0])
    expect(toastSuccessMock).toHaveBeenCalledTimes(1)
    expect(toastSuccessMock).toHaveBeenCalledWith('Label created')
    expect(result.current.newLabelName).toBe('')
    expect(result.current.newLabelColor).toBe('#ff0000')
  })

  it('guards blank names without creating, linking, or clearing the value', async () => {
    const { result } = renderIssueDetailHook(() => useLabelsConcern(issue, ORG))
    act(() => result.current.setNewLabelName('  '))

    await act(async () => result.current.createAndLink())

    expect(createMutation).not.toHaveBeenCalled()
    expect(addMutation).not.toHaveBeenCalled()
    expect(result.current.newLabelName).toBe('  ')
  })

  it('uses the create-label fallback and preserves the name when linking fails', async () => {
    addMutation.mockRejectedValueOnce('link rejected')
    const { result } = renderIssueDetailHook(() => useLabelsConcern(issue, ORG))
    act(() => result.current.setNewLabelName('Critical'))

    await act(async () => result.current.createAndLink())

    expect(createMutation).toHaveBeenCalledTimes(1)
    expect(addMutation).toHaveBeenCalledTimes(1)
    expect(toastErrorMock).toHaveBeenCalledWith('Failed to create label')
    expect(toastSuccessMock).not.toHaveBeenCalled()
    expect(result.current.newLabelName).toBe('Critical')
  })
})
