import { useState } from 'react'
import { useCreateIssueComment, useIssueComments } from '../../../../hooks/queries/issues/comments'
import type { Issue } from '../../../../types'
import type { RichTextEditorValue } from '../../../editor'
import { richTextToPayload } from '../../../editor/richTextPayload'
import { runIssueCommand } from '../commands'

export const useCommentsConcern = (issue: Issue, organisationId: string) => {
  const { data: comments = [], isLoading: commentsLoading } = useIssueComments(organisationId, issue.id)
  const createComment = useCreateIssueComment()
  const [comment, setComment] = useState<RichTextEditorValue | null>(null)
  const [editorKey, setEditorKey] = useState(0)

  const submit = async () => {
    if (!comment?.text.trim()) return

    const payload = richTextToPayload(comment)
    const succeeded = await runIssueCommand(
      createComment.mutateAsync({
        organisation_id: organisationId,
        project_id: issue.project_id,
        issue_id: issue.id,
        description_json: payload.description_json ?? comment.json,
        description_html: payload.description_html,
        description_text: payload.description_text,
      }),
      { success: 'Comment added', error: 'Failed to add comment' },
    )
    if (succeeded) {
      setComment(null)
      setEditorKey((current) => current + 1)
    }
  }

  return {
    comments,
    commentsLoading,
    comment,
    setComment,
    editorKey,
    submit,
    pending: createComment.isPending,
  }
}
