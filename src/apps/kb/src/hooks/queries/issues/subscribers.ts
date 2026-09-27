import { createSubscribersModule } from '../../../api/issues/concepts/subscribers'
import { kbClient } from '../../../api/issues/client'
import { bindMutation, bindQuery } from './bindings'

const subscribersModule = createSubscribersModule(kbClient)

export const useIssueSubscribers = bindQuery(subscribersModule, 'forIssue')
export const useSubscribeToIssue = bindMutation(subscribersModule, 'subscribe')
export const useUnsubscribeFromIssue = bindMutation(subscribersModule, 'unsubscribe')