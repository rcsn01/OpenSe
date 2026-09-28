import { act } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  useAddIssueAssigneeMock,
  useIssueAssigneesMock,
  useOrganisationMemberProfilesMock,
  useRemoveIssueAssigneeMock,
  toastSuccessMock,
  toastErrorMock,
} = vi.hoisted(() => ({
  useAddIssueAssigneeMock: vi.fn(),
  useIssueAssigneesMock: vi.fn(),
  useOrganisationMemberProfilesMock: vi.fn(),
  useRemoveIssueAssigneeMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}))

vi.mock('../../../../hooks/queries/issues/assignees', () => ({
  useAddIssueAssignee: useAddIssueAssigneeMock,
  useIssueAssignees: useIssueAssigneesMock,
  useRemoveIssueAssignee: useRemoveIssueAssigneeMock,
}))

vi.mock('../../../../hooks/queries/issues/memberProfiles', () => ({
  useOrganisationMemberProfiles: useOrganisationMemberProfilesMock,
}))

vi.mock('sonner', () => ({ toast: { success: toastSuccessMock, error: toastErrorMock } }))

import { useAssigneesConcern } from '../concerns/assigneesConcern'
import {
  ORG,
  makeAssignee,
  makeIssue,
  makeMember,
  renderIssueDetailHook,
} from './issueDetailTestUtils'

const issue = makeIssue()
const linkedAssignee = makeAssignee('assignee-1', 'profile-1')
const linkedMember = makeMember('profile-1')
const availableMember = makeMember('profile-2')
const addMutation = vi.fn()
const removeMutation = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  addMutation.mockResolvedValue({ id: 'created-assignee' })
  removeMutation.mockResolvedValue({ id: 'removed-assignee' })
  useIssueAssigneesMock.mockReturnValue({ data: [linkedAssignee] })
  useOrganisationMemberProfilesMock.mockReturnValue({ data: [linkedMember, availableMember] })
  useAddIssueAssigneeMock.mockReturnValue({ mutateAsync: addMutation, isPending: false })
  useRemoveIssueAssigneeMock.mockReturnValue({ mutateAsync: removeMutation, isPending: false })
})

describe('useAssigneesConcern', () => {
  it('filters linked profiles and maps names for the sidebar picker', () => {
    const { result } = renderIssueDetailHook(() => useAssigneesConcern(issue, ORG))

    expect(result.current.items).toEqual([linkedAssignee])
    expect(result.current.available).toEqual([availableMember])
    expect(result.current.labeledItems).toEqual([{ id: linkedAssignee.id, label: 'profile-1' }])
    expect(result.current.labeledOptions).toEqual([{ value: 'profile-2', label: 'profile-2' }])
  })

  it('guards an empty selection without mutating', async () => {
    const { result } = renderIssueDetailHook(() => useAssigneesConcern(issue, ORG))

    await act(async () => result.current.addSelected())

    expect(addMutation).not.toHaveBeenCalled()
    expect(toastSuccessMock).not.toHaveBeenCalled()
    expect(toastErrorMock).not.toHaveBeenCalled()
  })

  it('adds the selected profile using the original payload and resets on success', async () => {
    const { result } = renderIssueDetailHook(() => useAssigneesConcern(issue, ORG))
    act(() => result.current.setSelectedId(availableMember.profile_id))

    await act(async () => result.current.addSelected())

    expect(addMutation).toHaveBeenCalledWith({
      organisationId: ORG,
      projectId: issue.project_id,
      issueId: issue.id,
      profileId: availableMember.profile_id,
    })
    expect(toastSuccessMock).toHaveBeenCalledWith('Assignee added')
    expect(result.current.selectedId).toBe('')
  })

  it('removes by assignee row id with the original payload and toast', async () => {
    const { result } = renderIssueDetailHook(() => useAssigneesConcern(issue, ORG))

    await act(async () => result.current.removeItem(linkedAssignee.id))

    expect(removeMutation).toHaveBeenCalledWith({
      organisationId: ORG,
      issueId: issue.id,
      assigneeId: linkedAssignee.id,
    })
    expect(toastSuccessMock).toHaveBeenCalledWith('Assignee removed')
  })
})
