import { act } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  useIssueSubscribersMock,
  useSubscribeToIssueMock,
  useUnsubscribeFromIssueMock,
  toastSuccessMock,
  toastErrorMock,
} = vi.hoisted(() => ({
  useIssueSubscribersMock: vi.fn(),
  useSubscribeToIssueMock: vi.fn(),
  useUnsubscribeFromIssueMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}))

vi.mock('../../../../hooks/queries/issues/subscribers', () => ({
  useIssueSubscribers: useIssueSubscribersMock,
  useSubscribeToIssue: useSubscribeToIssueMock,
  useUnsubscribeFromIssue: useUnsubscribeFromIssueMock,
}))

vi.mock('sonner', () => ({ toast: { success: toastSuccessMock, error: toastErrorMock } }))

import { useSubscriptionConcern } from '../concerns/subscriptionConcern'
import { ORG, makeIssue, makeSubscriber, renderIssueDetailHook } from './issueDetailTestUtils'

const issue = makeIssue()
const profileId = 'profile-1'
const subscriber = makeSubscriber('subscriber-1', profileId)
const subscribeMutation = vi.fn()
const unsubscribeMutation = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  subscribeMutation.mockResolvedValue({ id: 'created-subscriber' })
  unsubscribeMutation.mockResolvedValue({ id: 'removed-subscriber' })
  useIssueSubscribersMock.mockReturnValue({ data: [] })
  useSubscribeToIssueMock.mockReturnValue({ mutateAsync: subscribeMutation, isPending: false })
  useUnsubscribeFromIssueMock.mockReturnValue({ mutateAsync: unsubscribeMutation, isPending: false })
})

describe('useSubscriptionConcern', () => {
  it('does nothing when there is no profile', async () => {
    const { result } = renderIssueDetailHook(() => useSubscriptionConcern(issue, ORG, null))

    await act(async () => result.current.toggle())

    expect(subscribeMutation).not.toHaveBeenCalled()
    expect(unsubscribeMutation).not.toHaveBeenCalled()
  })

  it('subscribes with the original payload when there is no current subscription', async () => {
    const { result } = renderIssueDetailHook(() => useSubscriptionConcern(issue, ORG, profileId))

    await act(async () => result.current.toggle())

    expect(subscribeMutation).toHaveBeenCalledWith({
      organisationId: ORG,
      projectId: issue.project_id,
      issueId: issue.id,
      profileId,
    })
    expect(toastSuccessMock).toHaveBeenCalledWith('Subscribed to issue')
  })

  it('unsubscribes by subscriber row id when the current profile is subscribed', async () => {
    useIssueSubscribersMock.mockReturnValue({ data: [subscriber] })
    const { result } = renderIssueDetailHook(() => useSubscriptionConcern(issue, ORG, profileId))

    expect(result.current.currentSubscriber).toEqual(subscriber)
    await act(async () => result.current.toggle())

    expect(unsubscribeMutation).toHaveBeenCalledWith({
      organisationId: ORG,
      issueId: issue.id,
      subscriberId: subscriber.id,
    })
    expect(toastSuccessMock).toHaveBeenCalledWith('Unsubscribed from issue')
  })

  it('uses the subscription fallback for a non-Error rejection', async () => {
    subscribeMutation.mockRejectedValueOnce('offline')
    const { result } = renderIssueDetailHook(() => useSubscriptionConcern(issue, ORG, profileId))

    await act(async () => result.current.toggle())

    expect(toastErrorMock).toHaveBeenCalledWith('Failed to update subscription')
  })
})
