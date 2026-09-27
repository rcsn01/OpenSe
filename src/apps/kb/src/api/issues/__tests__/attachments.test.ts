import { describe, expect, it } from 'vitest'
import { createKbTestClient } from '../../__tests__/kbTestClient'
import { createAttachmentsModule } from '../concepts/attachments'

const ORG = 'org-1'
const PROJECT = 'proj-1'
const ISSUE = 'issue-1'
const VIEWER = 'viewer'
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

const file = () => new File(['image-bytes'], 'my image.png', { type: 'image/png' })

describe('attachments concept', () => {
  it('uploads to storage, inserts metadata, returns a signed URL, and journals', async () => {
    const client = createKbTestClient({
      currentUser: VIEWER,
      tables: { issue_attachments: [], issue_activities: [] },
    })
    const attachments = createAttachmentsModule(client)

    const attachment = await attachments.mutations.upload({
      organisation_id: ORG,
      project_id: PROJECT,
      issue_id: ISSUE,
      file: file(),
    })
    await flush()

    expect(attachment).toMatchObject({
      name: 'my image.png',
      title: 'my image.png',
      description_text: 'image/png',
      status: 'active',
      signed_url: expect.stringMatching(/^http:\/\/test\/signed\/open-kb-assets\//),
    })
    expect(attachment.metadata).toMatchObject({
      bucket: 'open-kb-assets',
      file_name: 'my image.png',
      mime_type: 'image/png',
      size: 11,
    })
    expect(Object.keys(client.storageObjects)).toHaveLength(1)
    expect(client.tables.issue_activities[0]).toMatchObject({ name: 'attachment.added', title: 'Added attachment' })
  })

  it('compensates the storage upload when metadata insertion fails', async () => {
    const client = createKbTestClient({
      failInsertsOn: ['issue_attachments'],
      tables: { issue_attachments: [] },
    })
    const attachments = createAttachmentsModule(client)

    await expect(
      attachments.mutations.upload({ organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, file: file() }),
    ).rejects.toThrow('seeded insert failure')
    expect(client.storageObjects).toEqual({})
    expect(client.tables.issue_attachments).toHaveLength(0)
  })

  it('fetch signs URLs and remove soft-deletes, removes storage object and journals', async () => {
    const client = createKbTestClient({
      currentUser: VIEWER,
      tables: {
        issue_attachments: [
          {
            id: 'a1',
            organisation_id: ORG,
            project_id: PROJECT,
            issue_id: ISSUE,
            name: 'file.png',
            title: 'file.png',
            status: 'active',
            metadata: { storage_path: 'org-1/proj-1/issues/issue-1/file.png' },
            created_at: '2026-01-01',
            deleted_at: null,
          },
        ],
        issue_activities: [],
      },
    })
    client.storageObjects['open-kb-assets/org-1/proj-1/issues/issue-1/file.png'] = 'bytes:1'
    const attachments = createAttachmentsModule(client)

    const rows = await attachments.fetch.forIssue(ORG, ISSUE)
    expect(rows[0].signed_url).toBe('http://test/signed/open-kb-assets/org-1/proj-1/issues/issue-1/file.png')

    await attachments.mutations.remove({
      organisationId: ORG,
      issueId: ISSUE,
      attachmentId: 'a1',
      storagePath: 'org-1/proj-1/issues/issue-1/file.png',
    })
    await flush()
    expect(client.tables.issue_attachments[0]).toMatchObject({ deleted_at: expect.any(String), status: 'deleted' })
    expect(client.storageObjects['open-kb-assets/org-1/proj-1/issues/issue-1/file.png']).toBeUndefined()
    expect(client.tables.issue_activities[0]).toMatchObject({ name: 'attachment.removed', title: 'Removed attachment' })
  })
})