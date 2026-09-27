import { describe, expect, it } from 'vitest'
import { createKbTestClient } from '../../__tests__/kbTestClient'
import { createAssigneesModule } from '../concepts/assignees'

const ORG = 'org-1'
const PROJECT = 'proj-1'
const ISSUE = 'issue-1'
const VIEWER = 'viewer'
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('assignees concept', () => {
  it('fetch enriches profiles and supports project and multi-issue scopes', async () => {
    const client = createKbTestClient({
      tables: {
        issue_assignees: [
          { id: 'a1', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, profile_id: 'alice', created_at: '2026-01-01', deleted_at: null },
          { id: 'a2', organisation_id: ORG, project_id: PROJECT, issue_id: 'issue-2', profile_id: 'bob', created_at: '2026-01-02', deleted_at: null },
          { id: 'a3', organisation_id: ORG, project_id: 'other-project', issue_id: 'issue-3', profile_id: 'alice', created_at: '2026-01-03', deleted_at: null },
        ],
        profiles: [
          { id: 'alice', email: 'alice@x.dev', full_name: 'Alice', username: 'alice', avatar_url: null },
          { id: 'bob', email: 'bob@x.dev', full_name: 'Bob', username: 'bob', avatar_url: null },
        ],
      },
    })
    const assignees = createAssigneesModule(client)

    const forIssue = await assignees.fetch.forIssue(ORG, ISSUE)
    expect(forIssue[0].profile?.full_name).toBe('Alice')
    expect((await assignees.fetch.forProject(ORG, PROJECT)).map((row) => row.id)).toEqual(['a1', 'a2'])
    expect((await assignees.fetch.forIssues(ORG, [ISSUE, 'issue-2', ISSUE])).map((row) => row.id)).toEqual(['a1', 'a2'])
    expect(await assignees.fetch.forIssues(ORG, [])).toEqual([])
  })

  it('add journals assignee.added; remove writes only deleted_at and journals previous profile', async () => {
    const client = createKbTestClient({
      currentUser: VIEWER,
      tables: { issue_assignees: [], issue_activities: [] },
    })
    const assignees = createAssigneesModule(client)

    const assignee = await assignees.mutations.add({
      organisationId: ORG,
      projectId: PROJECT,
      issueId: ISSUE,
      profileId: 'alice',
    })
    await flush()
    expect(assignee).toMatchObject({ profile_id: 'alice', profile: null })
    expect(client.tables.issue_activities[0]).toMatchObject({ name: 'assignee.added', title: 'Added assignee' })

    await assignees.mutations.remove({ organisationId: ORG, issueId: ISSUE, assigneeId: assignee.id })
    await flush()
    expect(client.tables.issue_assignees[0].deleted_at).toBeTruthy()
    expect(client.tables.issue_assignees[0]).not.toHaveProperty('status')
    expect(client.tables.issue_activities[1]).toMatchObject({ name: 'assignee.removed', title: 'Removed assignee' })
    expect((client.tables.issue_activities[1].payload as Record<string, unknown>).previous).toEqual({ profile_id: 'alice' })
  })
})