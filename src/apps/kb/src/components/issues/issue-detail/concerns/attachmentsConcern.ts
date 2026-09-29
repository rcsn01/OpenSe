import { useState } from 'react'
import type { ChangeEvent } from 'react'
import { useIssueAttachments, useRemoveIssueAttachment, useUploadIssueAttachment } from '../../../../hooks/queries/issues/attachments'
import type { Issue } from '../../../../types'
import { runIssueCommand } from '../commands'

export const useAttachmentsConcern = (issue: Issue, organisationId: string) => {
  const { data: attachments, isLoading: attachmentsLoading } = useIssueAttachments(organisationId, issue.id)
  const [selectedFile, setSelectedFile] = useState<File | null>(null)
  const [fileInputKey, setFileInputKey] = useState(0)
  const uploadAttachment = useUploadIssueAttachment()
  const removeAttachment = useRemoveIssueAttachment()

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    setSelectedFile(event.target.files?.[0] ?? null)
  }

  const uploadSelected = async () => {
    if (!selectedFile) return

    const succeeded = await runIssueCommand(
      uploadAttachment.mutateAsync({
        organisation_id: organisationId,
        project_id: issue.project_id,
        issue_id: issue.id,
        file: selectedFile,
      }),
      { success: 'Attachment uploaded', error: 'Failed to upload attachment' },
    )
    if (succeeded) {
      setSelectedFile(null)
      setFileInputKey((current) => current + 1)
    }
  }

  const remove = (attachmentId: string, storagePath?: string | null) =>
    runIssueCommand(
      removeAttachment.mutateAsync({ organisationId, issueId: issue.id, attachmentId, storagePath }),
      { success: 'Attachment removed', error: 'Failed to remove attachment' },
    )

  return {
    attachments: attachments ?? [],
    attachmentsLoading,
    selectedFile,
    fileInputKey,
    handleFileChange,
    uploadSelected,
    remove,
    uploadPending: uploadAttachment.isPending,
    removePending: removeAttachment.isPending,
  }
}
