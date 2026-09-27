import { describe, expect, it } from 'vitest'
import { createKbTestClient } from '../../__tests__/kbTestClient'
import { createBlockersModule } from '../concepts/blockers'

const ORG = 'org-1'
const PROJECT = 'proj-1'
const ISSUE = 'issue-1'
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

const issueRow = (id: string, title: string) => ({ id, organisation_id: ORG, project_id: PROJECT, title, deleted_at: null })

describe('blockers concept', () => {
  it('fetches one issue and batches across issue ids with blocker issue enrichment', async () => {
    const client = createKbTestClient({
      tables: {
        issue_blockers: [
          { id: 'b1', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, blocker_issue_id: 'blocking', created_at: '2026-01-01', deleted_at: null },
          { id: 'b2', organisation_id: ORG, project_id: PROJECT, issue_id: 'issue-2', blocker_issue_id: 'missing', created_at: '2026-01-02', deleted_at: null },
        ],
        issues: [issueRow('blocking', 'Blocking issue')],
      },
    })
    const blockers = createBlockersModule(client)

    const one = await blockers.fetch.forIssue(ORG, ISSUE)
    expect(one[0].blocker_issue).toMatchObject({ id: 'blocking', title: 'Blocking issue' })
    expect(await blockers.fetch.forIssues(ORG, [])).toEqual([])
    const batch = await blockers.fetch.forIssues(ORG, [ISSUE, ISSUE, 'issue-2'])
    expect(batch).toHaveLength(2)
    expect(batch.find((row) => row.id === 'b2')?.blocker_issue).toBeNull()
  })

  it('add journals blocker title; remove soft-deletes and records blocker_issue_id', async () => {
    const client = createKbTestClient({
      currentUser: 'viewer',
      tables: {
        issue_blockers: [],
        issue_activities: [],
        issues: [issueRow('blocking', 'Blocking issue')],
      },
    })
    const blockers = createBlockersModule(client)

    const blocker = await blockers.mutations.add({
      organisationId: ORG,
      projectId: PROJECT,
      issueId: ISSUE,
      blockerIssueId: 'blocking',
    })
    await flush()
    expect(blocker.blocker_issue?.title).toBe('Blocking issue')
    expect(client.tables.issue_activities[0]).toMatchObject({ name: 'blocker.added', description_text: 'Blocking issue' })

    await blockers.mutations.remove({ organisationId: ORG, issueId: ISSUE, blockerId: blocker.id })
    await flush()
    expect(client.tables.issue_blockers[0]).toMatchObject({ deleted_at: expect.any(String), status: 'deleted' })
    expect((client.tables.issue_activities[1].payload as Record<string, unknown>).previous).toEqual({
      blocker_issue_id: 'blocking',
    })
  })
})