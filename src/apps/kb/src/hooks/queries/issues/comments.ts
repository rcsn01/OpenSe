import { createCommentsModule } from '../../../api/issues/concepts/comments'
import { kbClient } from '../../../api/issues/client'
import { bindMutation, bindQuery } from './bindings'

const commentsModule = createCommentsModule(kbClient)

export const useIssueComments = bindQuery(commentsModule, 'forIssue')
export const useCreateIssueComment = bindMutation(commentsModule, 'create')