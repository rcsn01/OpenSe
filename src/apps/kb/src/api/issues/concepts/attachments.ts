// Issue attachments — storage upload with compensating remove, signed URLs (plan §4: attachments concept).
import type { IssueAttachment, IssueAttachmentInput } from '../../../types'
import type { KbClient, KbRow } from '../../client'
import { issueKeys } from '../kbKeys'
import {
  OPEN_KB_ASSETS_BUCKET,
  fireAndForget,
  journalIssueActivity,
  liveRows,
  scoped,
  signedAttachmentUrls,
  softDelete,
  unwrap,
} from '../../runtime'

export const ISSUE_ATTACHMENT_SELECT = `
  id,
  organisation_id,
  project_id,
  issue_id,
  name,
  title,
  description_text,
  status,
  metadata,
  created_by,
  created_at,
  updated_at,
  deleted_at
`

export interface RemoveIssueAttachmentInput {
  organisationId: string
  issueId: string
  attachmentId: string
  storagePath?: string | null
}

const toIssueAttachment = (row: KbRow): IssueAttachment => row as unknown as IssueAttachment

const sanitizeFileName = (name: string) =>
  name
    .trim()
    .replace(/[/\\?%*:|"<>]/g, '-')
    .replace(/\s+/g, '-')
    .replace(/-+/g, '-')
    .slice(0, 140) || 'attachment'

export const createAttachmentsModule = (client: KbClient) => {
  const keys = {
    forIssue: issueKeys.attachments,
    forProject: issueKeys.projectAttachments,
  }

  const fetch = {
    forIssue: async (organisationId: string, issueId: string): Promise<IssueAttachment[]> => {
      const rows = (await unwrap(
        liveRows(
          scoped(client.from('issue_attachments').select(ISSUE_ATTACHMENT_SELECT), organisationId).eq('issue_id', issueId),
        ).order('created_at', { ascending: false }),
      )).map(toIssueAttachment)
      return signedAttachmentUrls(client, rows)
    },

    forProject: async (organisationId: string, projectId: string): Promise<IssueAttachment[]> => {
      const rows = (await unwrap(
        liveRows(
          scoped(client.from('issue_attachments').select(ISSUE_ATTACHMENT_SELECT), organisationId).eq('project_id', projectId),
        ).order('created_at', { ascending: false }),
      )).map(toIssueAttachment)
      return signedAttachmentUrls(client, rows)
    },
  }

  const mutations = {
    upload: async (input: IssueAttachmentInput): Promise<IssueAttachment> => {
      const fileName = sanitizeFileName(input.file.name)
      const storagePath = `${input.organisation_id}/${input.project_id}/issues/${input.issue_id}/${Date.now()}-${fileName}`

      const { error: uploadError } = await client.storage
        .from(OPEN_KB_ASSETS_BUCKET)
        .upload(storagePath, input.file, {
          cacheControl: '3600',
          contentType: input.file.type || undefined,
          upsert: false,
        })

      if (uploadError) throw uploadError

      const metadata = {
        storage_path: storagePath,
        bucket: OPEN_KB_ASSETS_BUCKET,
        file_name: input.file.name,
        mime_type: input.file.type || null,
        size: input.file.size,
      }

      const row = await client
        .from('issue_attachments')
        .insert({
          organisation_id: input.organisation_id,
          project_id: input.project_id,
          issue_id: input.issue_id,
          name: input.file.name,
          title: input.file.name,
          description_text: input.file.type || null,
          status: 'active',
          metadata,
        })
        .select(ISSUE_ATTACHMENT_SELECT)
        .single()

      if (row.error) {
        // Compensating action: never leave an orphaned object in storage.
        await client.storage.from(OPEN_KB_ASSETS_BUCKET).remove([storagePath])
        throw row.error
      }

      const [attachment] = await signedAttachmentUrls(client, [toIssueAttachment(row.data as KbRow)])
      await fireAndForget(
        journalIssueActivity(client, {
          organisationId: input.organisation_id,
          projectId: input.project_id,
          issueId: input.issue_id,
          event: 'attachment.added',
          title: 'Added attachment',
          description: input.file.name,
          entity: 'issue_attachment',
          entityId: attachment.id,
          current: metadata,
        }),
      )
      return attachment
    },

    remove: async (input: RemoveIssueAttachmentInput): Promise<void> => {
      const { data } = await scoped(
        client.from('issue_attachments').select(ISSUE_ATTACHMENT_SELECT),
        input.organisationId,
      )
        .eq('id', input.attachmentId)
        .maybeSingle()
      const attachment = data ? toIssueAttachment(data) : null

      await softDelete(client, 'issue_attachments', input.organisationId, input.attachmentId)

      if (input.storagePath) {
        await client.storage.from(OPEN_KB_ASSETS_BUCKET).remove([input.storagePath])
      }

      if (attachment?.project_id && attachment.issue_id) {
        await fireAndForget(
          journalIssueActivity(client, {
            organisationId: input.organisationId,
            projectId: attachment.project_id,
            issueId: attachment.issue_id,
            event: 'attachment.removed',
            title: 'Removed attachment',
            description: attachment.name,
            entity: 'issue_attachment',
            entityId: input.attachmentId,
            previous: attachment.metadata,
          }),
        )
      }
    },
  }

  const invalidates = {
    upload: (input: IssueAttachmentInput) => [
      issueKeys.attachments(input.organisation_id, input.issue_id),
      issueKeys.activities(input.organisation_id, input.issue_id),
    ],
    remove: (input: RemoveIssueAttachmentInput) => [
      issueKeys.attachments(input.organisationId, input.issueId),
      issueKeys.activities(input.organisationId, input.issueId),
    ],
  }

  return { keys, fetch, mutations, invalidates }
}