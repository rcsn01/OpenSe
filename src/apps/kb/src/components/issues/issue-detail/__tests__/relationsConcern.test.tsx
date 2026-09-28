import { act } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  useIssueRelationsMock,
  useIssuesMock,
  useAddIssueRelationMock,
  useRemoveIssueRelationMock,
  toastSuccessMock,
  toastErrorMock,
} = vi.hoisted(() => ({
  useIssueRelationsMock: vi.fn(),
  useIssuesMock: vi.fn(),
  useAddIssueRelationMock: vi.fn(),
  useRemoveIssueRelationMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}))

vi.mock('../../../../hooks/queries/issues/relations', () => ({
  useIssueRelations: useIssueRelationsMock,
  useAddIssueRelation: useAddIssueRelationMock,
  useRemoveIssueRelation: useRemoveIssueRelationMock,
}))

vi.mock('../../../../hooks/queries/issues/issue', () => ({ useIssues: useIssuesMock }))
vi.mock('sonner', () => ({ toast: { success: toastSuccessMock, error: toastErrorMock } }))

import { useRelationsConcern } from '../concerns/relationsConcern'
import { ORG, makeIssue, makeRelation, renderIssueDetailHook } from './issueDetailTestUtils'

const issue = makeIssue()
const relatedIssue = makeIssue({ id: 'related-issue', sequence_id: 2, title: 'Related issue' })
const duplicateIssue = makeIssue({ id: 'duplicate-issue', sequence_id: 3, title: 'Duplicate issue' })
const availableIssue = makeIssue({ id: 'available-issue', sequence_id: 4, title: 'Available issue' })
const relations = [
  makeRelation('related-link', relatedIssue.id, 'related', relatedIssue),
  makeRelation('duplicate-link', duplicateIssue.id, 'duplicate', duplicateIssue),
]
const addMutation = vi.fn()
const removeMutation = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  addMutation.mockResolvedValue({ id: 'created-relation' })
  removeMutation.mockResolvedValue({ id: 'removed-relation' })
  useIssueRelationsMock.mockReturnValue({ data: relations })
  useIssuesMock.mockReturnValue({ data: [issue, relatedIssue, duplicateIssue, availableIssue] })
  useAddIssueRelationMock.mockReturnValue({ mutateAsync: addMutation, isPending: false })
  useRemoveIssueRelationMock.mockReturnValue({ mutateAsync: removeMutation, isPending: false })
})

describe('useRelationsConcern', () => {
  it('excludes self and relations already linked for the selected relation type', () => {
    const { result } = renderIssueDetailHook(() => useRelationsConcern(issue, ORG))
    expect(result.current.availableIssues).toEqual([duplicateIssue, availableIssue])

    act(() => result.current.setRelationType('duplicate'))

    expect(result.current.availableIssues).toEqual([relatedIssue, availableIssue])
  })

  it('guards empty selection and adds with the selected relation type', async () => {
    const { result } = renderIssueDetailHook(() => useRelationsConcern(issue, ORG))

    await act(async () => result.current.addSelected())
    expect(addMutation).not.toHaveBeenCalled()

    act(() => {
      result.current.setRelationType('duplicate')
      result.current.setSelectedIssueId(availableIssue.id)
    })
    await act(async () => result.current.addSelected())

    expect(addMutation).toHaveBeenCalledWith({
      organisationId: ORG,
      projectId: issue.project_id,
      issueId: issue.id,
      relatedIssueId: availableIssue.id,
      relationType: 'duplicate',
    })
    expect(result.current.selectedIssueId).toBe('')
    expect(result.current.relationType).toBe('duplicate')
    expect(toastSuccessMock).toHaveBeenCalledWith('Relation added')
  })

  it('retains the selected issue and reports the fallback on add failure', async () => {
    addMutation.mockRejectedValueOnce('offline')
    const { result } = renderIssueDetailHook(() => useRelationsConcern(issue, ORG))
    act(() => result.current.setSelectedIssueId(availableIssue.id))

    await act(async () => result.current.addSelected())

    expect(result.current.selectedIssueId).toBe(availableIssue.id)
    expect(toastErrorMock).toHaveBeenCalledWith('Failed to add relation')
  })

  it('removes a relation by row id', async () => {
    const { result } = renderIssueDetailHook(() => useRelationsConcern(issue, ORG))

    await act(async () => result.current.removeItem('related-link'))

    expect(removeMutation).toHaveBeenCalledWith({ organisationId: ORG, issueId: issue.id, relationId: 'related-link' })
    expect(toastSuccessMock).toHaveBeenCalledWith('Relation removed')
  })

  it('uses the removal fallback for a non-Error rejection', async () => {
    removeMutation.mockRejectedValueOnce('offline')
    const { result } = renderIssueDetailHook(() => useRelationsConcern(issue, ORG))

    await act(async () => result.current.removeItem('related-link'))

    expect(toastErrorMock).toHaveBeenCalledWith('Failed to remove relation')
  })
})
