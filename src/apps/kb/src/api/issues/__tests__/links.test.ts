import { describe, expect, it } from 'vitest'
import { createKbTestClient } from '../../__tests__/kbTestClient'
import { createLinksModule } from '../concepts/links'

const ORG = 'org-1'
const PROJECT = 'proj-1'
const ISSUE = 'issue-1'
const VIEWER = 'viewer-1'

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('links concept', () => {
  it('fetch returns live links for the issue, newest first', async () => {
    const client = createKbTestClient({
      currentUser: VIEWER,
      tables: {
        issue_links: [
          { id: 'l1', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, title: 'Old', url: 'https://a.dev/', link_type: 'external', status: 'active', created_at: '2026-01-01T00:00:00Z', deleted_at: null },
          { id: 'l2', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, title: 'New', url: 'https://b.dev/', link_type: 'external', status: 'active', created_at: '2026-01-02T00:00:00Z', deleted_at: null },
          { id: 'l3', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, title: 'Dead', url: 'https://c.dev/', link_type: 'external', status: 'active', created_at: '2026-01-03T00:00:00Z', deleted_at: '2026-01-04T00:00:00Z' },
        ],
      },
    })
    const links = createLinksModule(client)

    const rows = await links.fetch.forIssue(ORG, ISSUE)
    expect(rows.map((row) => row.id)).toEqual(['l2', 'l1'])
  })

  it('add normalizes the URL, falls back to hostname title and journals link.added', async () => {
    const client = createKbTestClient({
      currentUser: VIEWER,
      tables: { issue_links: [], issue_activities: [] },
    })
    const links = createLinksModule(client)

    const link = await links.mutations.add({
      organisationId: ORG,
      projectId: PROJECT,
      issueId: ISSUE,
      url: 'github.com/opense',
      linkType: 'external',
    })
    await flush()

    expect(link).toMatchObject({
      url: 'https://github.com/opense',
      title: 'github.com',
      link_type: 'external',
      description_text: 'https://github.com/opense',
      status: 'active',
    })
    expect(client.tables.issue_activities[0]).toMatchObject({
      name: 'link.added',
      title: 'Added link',
      description_text: 'github.com',
    })

    const titled = await links.mutations.add({
      organisationId: ORG,
      projectId: PROJECT,
      issueId: ISSUE,
      title: '  Custom Title  ',
      url: 'https://example.dev/docs',
      linkType: 'external',
    })
    expect(titled.title).toBe('Custom Title')
  })

  it('remove soft-deletes with status and journals link.removed', async () => {
    const client = createKbTestClient({
      currentUser: VIEWER,
      tables: {
        issue_links: [
          { id: 'l1', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, title: 'Docs', url: 'https://docs.dev/', link_type: 'external', status: 'active', created_at: '2026-01-01T00:00:00Z', deleted_at: null },
        ],
        issue_activities: [],
      },
    })
    const links = createLinksModule(client)

    await links.mutations.remove({ organisationId: ORG, issueId: ISSUE, linkId: 'l1' })
    await flush()

    expect(client.tables.issue_links[0]).toMatchObject({ deleted_at: expect.any(String), status: 'deleted' })
    expect(client.tables.issue_activities[0]).toMatchObject({
      name: 'link.removed',
      title: 'Removed link',
      description_text: 'Docs',
    })
  })
})