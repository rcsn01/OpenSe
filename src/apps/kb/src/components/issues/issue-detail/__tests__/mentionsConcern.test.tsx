import { act } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  useAddIssueMentionMock,
  useIssueMentionsMock,
  useOrganisationMemberProfilesMock,
  useRemoveIssueMentionMock,
  toastSuccessMock,
  toastErrorMock,
} = vi.hoisted(() => ({
  useAddIssueMentionMock: vi.fn(),
  useIssueMentionsMock: vi.fn(),
  useOrganisationMemberProfilesMock: vi.fn(),
  useRemoveIssueMentionMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}))

vi.mock('../../../../hooks/queries/issues/mentions', () => ({
  useAddIssueMention: useAddIssueMentionMock,
  useIssueMentions: useIssueMentionsMock,
  useRemoveIssueMention: useRemoveIssueMentionMock,
}))

vi.mock('../../../../hooks/queries/issues/memberProfiles', () => ({
  useOrganisationMemberProfiles: useOrganisationMemberProfilesMock,
}))

vi.mock('sonner', () => ({ toast: { success: toastSuccessMock, error: toastErrorMock } }))

import { useMentionsConcern } from '../concerns/mentionsConcern'
import {
  ORG,
  makeIssue,
  makeMember,
  makeMention,
  renderIssueDetailHook,
} from './issueDetailTestUtils'

const issue = makeIssue()
const linkedMention = makeMention('mention-1', 'profile-1')
const linkedMember = makeMember('profile-1')
const availableMember = makeMember('profile-2')
const addMutation = vi.fn()
const removeMutation = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  addMutation.mockResolvedValue({ id: 'created-mention' })
  removeMutation.mockResolvedValue({ id: 'removed-mention' })
  useIssueMentionsMock.mockReturnValue({ data: [linkedMention] })
  useOrganisationMemberProfilesMock.mockReturnValue({ data: [linkedMember, availableMember] })
  useAddIssueMentionMock.mockReturnValue({ mutateAsync: addMutation, isPending: false })
  useRemoveIssueMentionMock.mockReturnValue({ mutateAsync: removeMutation, isPending: false })
})

describe('useMentionsConcern', () => {
  it('filters already-mentioned profiles and formats the sidebar labels', () => {
    const { result } = renderIssueDetailHook(() => useMentionsConcern(issue, ORG))

    expect(result.current.items).toEqual([linkedMention])
    expect(result.current.available).toEqual([availableMember])
    expect(result.current.labeledItems).toEqual([{ id: linkedMention.id, label: 'profile-1' }])
    expect(result.current.labeledOptions).toEqual([{ value: 'profile-2', label: 'profile-2' }])
  })

  it('guards an empty selection without mutating', async () => {
    const { result } = renderIssueDetailHook(() => useMentionsConcern(issue, ORG))

    await act(async () => result.current.addSelected())

    expect(addMutation).not.toHaveBeenCalled()
    expect(toastSuccessMock).not.toHaveBeenCalled()
    expect(toastErrorMock).not.toHaveBeenCalled()
  })

  it('adds the selected profile with the original payload and resets on success', async () => {
    const { result } = renderIssueDetailHook(() => useMentionsConcern(issue, ORG))
    act(() => result.current.setSelectedId(availableMember.profile_id))

    await act(async () => result.current.addSelected())

    expect(addMutation).toHaveBeenCalledWith({
      organisationId: ORG,
      projectId: issue.project_id,
      issueId: issue.id,
      profileId: availableMember.profile_id,
    })
    expect(toastSuccessMock).toHaveBeenCalledWith('Mention added')
    expect(result.current.selectedId).toBe('')
  })

  it('removes by mention row id with the original payload and toast', async () => {
    const { result } = renderIssueDetailHook(() => useMentionsConcern(issue, ORG))

    await act(async () => result.current.removeItem(linkedMention.id))

    expect(removeMutation).toHaveBeenCalledWith({
      organisationId: ORG,
      issueId: issue.id,
      mentionId: linkedMention.id,
    })
    expect(toastSuccessMock).toHaveBeenCalledWith('Mention removed')
  })
})
