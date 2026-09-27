import { createAttachmentsModule } from '../../../api/issues/concepts/attachments'
import { kbClient } from '../../../api/issues/client'
import { bindMutation, bindQuery } from './bindings'

const attachmentsModule = createAttachmentsModule(kbClient)

export const useIssueAttachments = bindQuery(attachmentsModule, 'forIssue')
export const useProjectIssueAttachments = bindQuery(attachmentsModule, 'forProject')
export const useUploadIssueAttachment = bindMutation(attachmentsModule, 'upload')
export const useRemoveIssueAttachment = bindMutation(attachmentsModule, 'remove')