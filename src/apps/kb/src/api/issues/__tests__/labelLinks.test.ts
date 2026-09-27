import { describe, expect, it } from 'vitest'
import { createKbTestClient } from '../../__tests__/kbTestClient'
import { createLabelLinksModule } from '../concepts/labelLinks'

const ORG = 'org-1'
const PROJECT = 'proj-1'
const ISSUE = 'issue-1'
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('labelLinks concept', () => {
  it('fetch normalizes the embedded label object', async () => {
    const client = createKbTestClient({
      tables: {
        issue_labels: [
          { id: 'll1', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, label_id: 'label-1', created_at: '2026-01-01', deleted_at: null },
        ],
        labels: [
          { id: 'label-1', organisation_id: ORG, project_id: PROJECT, name: 'Bug', color: '#f00', parent_id: null },
        ],
      },
    })
    const labelLinks = createLabelLinksModule(client)

    const rows = await labelLinks.fetch.forIssue(ORG, ISSUE)
    expect(rows[0].label).toMatchObject({ id: 'label-1', name: 'Bug' })
  })

  it('add journals label name; remove soft-deletes only deleted_at (no status)', async () => {
    const client = createKbTestClient({
      currentUser: 'viewer',
      tables: {
        issue_labels: [],
        labels: [{ id: 'label-1', organisation_id: ORG, project_id: PROJECT, name: 'Bug', color: '#f00', parent_id: null }],
        issue_activities: [],
      },
    })
    const labelLinks = createLabelLinksModule(client)

    const link = await labelLinks.mutations.add({
      organisationId: ORG,
      projectId: PROJECT,
      issueId: ISSUE,
      labelId: 'label-1',
    })
    await flush()
    expect(link.label?.name).toBe('Bug')
    expect(client.tables.issue_activities[0]).toMatchObject({ name: 'label.added', description_text: 'Bug' })
    expect(client.tables.issue_labels[0]).not.toHaveProperty('status')

    await labelLinks.mutations.remove({ organisationId: ORG, issueId: ISSUE, linkId: link.id })
    await flush()
    expect(client.tables.issue_labels[0].deleted_at).toBeTruthy()
    expect(client.tables.issue_labels[0]).not.toHaveProperty('status')
    expect(client.tables.issue_activities[1]).toMatchObject({ name: 'label.removed', description_text: 'Bug' })
  })
})