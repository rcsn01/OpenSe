import { createReactionsModule } from '../../../api/issues/concepts/reactions'
import { kbClient } from '../../../api/issues/client'
import { bindMutation, bindQuery } from './bindings'

const reactionsModule = createReactionsModule(kbClient)

export const useIssueReactions = bindQuery(reactionsModule, 'forIssue')
export const useCommentReactions = bindQuery(reactionsModule, 'forComments')
export const useAddIssueReaction = bindMutation(reactionsModule, 'add')
export const useRemoveIssueReaction = bindMutation(reactionsModule, 'remove')
export const useAddCommentReaction = bindMutation(reactionsModule, 'addComment')
export const useRemoveCommentReaction = bindMutation(reactionsModule, 'removeComment')