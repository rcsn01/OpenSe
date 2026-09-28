import {
  useIssueSubscribers,
  useSubscribeToIssue,
  useUnsubscribeFromIssue,
} from '../../../../hooks/queries/issues/subscribers'
import type { Issue } from '../../../../types'
import { runIssueCommand } from '../commands'

export const useSubscriptionConcern = (issue: Issue, organisationId: string, profileId: string | null) => {
  const { data: subscribers = [] } = useIssueSubscribers(organisationId, issue.id)
  const subscribeToIssue = useSubscribeToIssue()
  const unsubscribeFromIssue = useUnsubscribeFromIssue()
  const currentSubscriber = subscribers.find((subscriber) => subscriber.profile_id === profileId)

  const toggle = () => {
    if (!profileId) return
    if (currentSubscriber) {
      return runIssueCommand(
        unsubscribeFromIssue.mutateAsync({ organisationId, issueId: issue.id, subscriberId: currentSubscriber.id }),
        { success: 'Unsubscribed from issue', error: 'Failed to update subscription' },
      )
    }
    return runIssueCommand(
      subscribeToIssue.mutateAsync({ organisationId, projectId: issue.project_id, issueId: issue.id, profileId }),
      { success: 'Subscribed to issue', error: 'Failed to update subscription' },
    )
  }

  return {
    subscribers,
    currentSubscriber,
    toggle,
    pending: subscribeToIssue.isPending || unsubscribeFromIssue.isPending,
  }
}
