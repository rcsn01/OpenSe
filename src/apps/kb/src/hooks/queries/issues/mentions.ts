import { createMentionsModule } from '../../../api/issues/concepts/mentions'
import { kbClient } from '../../../api/issues/client'
import { bindMutation, bindQuery } from './bindings'

const mentionsModule = createMentionsModule(kbClient)

export const useIssueMentions = bindQuery(mentionsModule, 'forIssue')
export const useAddIssueMention = bindMutation(mentionsModule, 'add')
export const useRemoveIssueMention = bindMutation(mentionsModule, 'remove')