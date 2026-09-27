import { describe, expect, it } from 'vitest'
import { createKbTestClient } from '../../__tests__/kbTestClient'
import { createActivitiesModule } from '../concepts/activities'

const ORG = 'org-1'
const ISSUE = 'issue-1'

describe('activities concept', () => {
  it('fetches live activity newest first and resolves actor_profile_id/created_by profiles', async () => {
    const client = createKbTestClient({
      tables: {
        issue_activities: [
          { id: 'a1', organisation_id: ORG, project_id: 'p1', issue_id: ISSUE, actor_profile_id: 'alice', created_by: 'fallback', name: 'old', created_at: '2026-01-01', deleted_at: null },
          { id: 'a2', organisation_id: ORG, project_id: 'p1', issue_id: ISSUE, actor_profile_id: null, created_by: 'bob', name: 'new', created_at: '2026-01-02', deleted_at: null },
          { id: 'a3', organisation_id: ORG, project_id: 'p1', issue_id: ISSUE, actor_profile_id: 'alice', created_by: null, name: 'dead', created_at: '2026-01-03', deleted_at: '2026-01-04' },
        ],
        profiles: [
          { id: 'alice', email: 'alice@x.dev', full_name: 'Alice', username: 'alice', avatar_url: null },
          { id: 'bob', email: 'bob@x.dev', full_name: 'Bob', username: 'bob', avatar_url: null },
        ],
      },
    })
    const activities = createActivitiesModule(client)

    const rows = await activities.fetch.forIssue(ORG, ISSUE)
    expect(rows.map((row) => row.id)).toEqual(['a2', 'a1'])
    expect(rows[0].actor_profile?.full_name).toBe('Bob')
    expect(rows[1].actor_profile?.full_name).toBe('Alice')
  })
})