import { describe, expect, it } from 'vitest'
import { createKbTestClient } from './kbTestClient'
import { createAnalyticsModule } from '../analytics'

const ORG = 'org-1'

const isoDate = (offsetDays: number) => {
  const date = new Date()
  date.setDate(date.getDate() + offsetDays)
  return date.toISOString().slice(0, 10)
}

describe('analytics concept', () => {
  it('fetch.summary counts live org rows and breaks down the issues', async () => {
    const client = createKbTestClient({
      tables: {
        projects: [
          { id: 'p1', organisation_id: ORG, name: 'Alpha', identifier: 'ALPHA', deleted_at: null },
          { id: 'p2', organisation_id: ORG, name: 'Beta', identifier: 'BETA', deleted_at: null },
          { id: 'p3', organisation_id: ORG, name: 'Deleted', identifier: 'GONE', deleted_at: '2026-01-01' },
          { id: 'p4', organisation_id: 'org-2', name: 'Elsewhere', identifier: 'ELSE', deleted_at: null },
        ],
        cycles: [{ id: 'c1', organisation_id: ORG, deleted_at: null }],
        modules: [{ id: 'm1', organisation_id: ORG, deleted_at: null }],
        intake_issues: [
          { id: 'in1', organisation_id: ORG, deleted_at: null },
          { id: 'in2', organisation_id: 'org-2', deleted_at: null },
        ],
        states: [
          { id: 's1', organisation_id: ORG, name: 'Done', group_key: 'completed', color: '#16a34a', deleted_at: null },
          { id: 's2', organisation_id: ORG, name: 'In Progress', group_key: 'started', color: '#ca8a04', deleted_at: null },
        ],
        issues: [
          {
            id: 'i1', organisation_id: ORG, project_id: 'p1', priority: 'high', state_id: 's1',
            created_at: `${isoDate(-3)}T10:00:00Z`, target_date: isoDate(-1), completed_at: `${isoDate(0)}T09:00:00Z`,
            deleted_at: null,
          },
          {
            id: 'i2', organisation_id: ORG, project_id: 'p1', priority: 'low', state_id: 's2',
            created_at: `${isoDate(0)}T11:00:00Z`, target_date: isoDate(-1), completed_at: null,
            deleted_at: null,
          },
          {
            id: 'i3', organisation_id: ORG, project_id: 'p2', priority: 'low', state_id: null,
            created_at: `${isoDate(0)}T12:00:00Z`, target_date: isoDate(3), completed_at: null,
            deleted_at: null,
          },
          {
            id: 'i4', organisation_id: ORG, project_id: 'p1', priority: 'urgent', state_id: 's1',
            created_at: `${isoDate(0)}T13:00:00Z`, target_date: null, completed_at: null,
            deleted_at: '2026-01-01',
          },
          {
            id: 'i5', organisation_id: 'org-2', project_id: 'p4', priority: 'medium', state_id: null,
            created_at: `${isoDate(0)}T14:00:00Z`, target_date: null, completed_at: null,
            deleted_at: null,
          },
        ],
      },
    })
    const analytics = createAnalyticsModule(client)

    const summary = await analytics.fetch.summary(ORG)

    // Head counts through the port: live rows of this organisation only.
    expect(summary.total_projects).toBe(2)
    expect(summary.total_cycles).toBe(1)
    expect(summary.total_modules).toBe(1)
    expect(summary.total_intake_requests).toBe(1)

    // Issue rows: live and org-scoped only.
    expect(summary.total_issues).toBe(3)
    expect(summary.completed_issues).toBe(1)
    expect(summary.open_issues).toBe(2)
    expect(summary.overdue_issues).toBe(1)
    expect(summary.due_soon_issues).toBe(1)
    expect(summary.average_completion_days).toBe(3)

    // Breakdowns come from the embedded project/state rows.
    expect(summary.issues_by_priority).toEqual(
      expect.arrayContaining([
        { id: 'high', label: 'High', value: 1, color: '#dc2626' },
        { id: 'low', label: 'Low', value: 2, color: '#2563eb' },
      ]),
    )
    expect(summary.issues_by_state).toEqual(
      expect.arrayContaining([
        { id: 's1', label: 'Done', value: 1, color: '#16a34a' },
        { id: 's2', label: 'In Progress', value: 1, color: '#ca8a04' },
        { id: 'none', label: 'No state', value: 1, color: '#64748b' },
      ]),
    )
    expect(summary.issues_by_project).toEqual(
      expect.arrayContaining([
        { id: 'p1', label: 'ALPHA · Alpha', value: 2, color: undefined },
        { id: 'p2', label: 'BETA · Beta', value: 1, color: undefined },
      ]),
    )
    expect(summary.issues_by_due_bucket).toEqual(
      expect.arrayContaining([
        { id: 'overdue', label: 'Overdue', value: 1, color: '#dc2626' },
        { id: 'due_soon', label: 'Due in 7 days', value: 1, color: '#ca8a04' },
        { id: 'completed', label: 'Completed', value: 1, color: '#16a34a' },
      ]),
    )

    // 14-day windows; every seeded live issue was created today, one completed today.
    expect(summary.issue_creation_trend).toHaveLength(14)
    expect(summary.issue_creation_trend.reduce((sum, item) => sum + item.issues, 0)).toBe(3)
    expect(summary.issue_completion_trend.reduce((sum, item) => sum + (item.completed ?? 0), 0)).toBe(1)
  })
})