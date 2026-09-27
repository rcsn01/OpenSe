import { describe, expect, it } from 'vitest'
import { createKbTestClient } from '../../__tests__/kbTestClient'
import { createRelationsModule } from '../concepts/relations'

const ORG = 'org-1'
const PROJECT = 'proj-1'
const ISSUE = 'issue-1'
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

const issueRow = (id: string, title: string) => ({
  id,
  organisation_id: ORG,
  project_id: PROJECT,
  title,
  deleted_at: null,
})

describe('relations concept', () => {
  it('fetch enriches live relations with related issues', async () => {
    const client = createKbTestClient({
      tables: {
        issue_relations: [
          { id: 'r1', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, related_issue_id: 'related', relation_type: 'related', created_at: '2026-01-01', deleted_at: null },
          { id: 'r2', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, related_issue_id: 'gone', relation_type: 'blocks', created_at: '2026-01-02', deleted_at: '2026-01-03' },
        ],
        issues: [issueRow('related', 'Related issue')],
      },
    })
    const relations = createRelationsModule(client)

    const rows = await relations.fetch.forIssue(ORG, ISSUE)
    expect(rows).toHaveLength(1)
    expect(rows[0].related_issue).toMatchObject({ id: 'related', title: 'Related issue' })
  })

  it('add journals and returns enriched issue; remove soft-deletes and journals previous values', async () => {
    const client = createKbTestClient({
      currentUser: 'viewer',
      tables: {
        issue_relations: [],
        issue_activities: [],
        issues: [issueRow('related', 'Related issue')],
      },
    })
    const relations = createRelationsModule(client)

    const relation = await relations.mutations.add({
      organisationId: ORG,
      projectId: PROJECT,
      issueId: ISSUE,
      relatedIssueId: 'related',
      relationType: 'related',
    })
    await flush()
    expect(relation.related_issue?.title).toBe('Related issue')
    expect(client.tables.issue_activities[0]).toMatchObject({ name: 'relation.added', title: 'Added related issue' })
    expect(client.tables.issue_activities[0].description_text).toBe('Related issue')

    await relations.mutations.remove({ organisationId: ORG, issueId: ISSUE, relationId: relation.id })
    await flush()
    expect(client.tables.issue_relations[0]).toMatchObject({ deleted_at: expect.any(String), status: 'deleted' })
    expect(client.tables.issue_activities[1]).toMatchObject({ name: 'relation.removed', title: 'Removed related issue' })
    expect((client.tables.issue_activities[1].payload as Record<string, unknown>).previous).toEqual({
      related_issue_id: 'related',
      relation_type: 'related',
    })
  })
})