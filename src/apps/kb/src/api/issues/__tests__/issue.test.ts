import { describe, expect, it } from 'vitest'
import type { IssueInput, IssueUpdateInput } from '../../../types'
import { createKbTestClient } from '../../__tests__/kbTestClient'
import { createIssueModule } from '../concepts/issue'
import { issueKeys } from '../kbKeys'
import { projectKeys } from '../../projects/kbKeys'

const ORG = 'org-1'
const PROJECT = 'proj-1'
const VIEWER = 'viewer'
const dateOffset = (days: number) => {
  const date = new Date()
  date.setDate(date.getDate() + days)
  return date.toISOString().slice(0, 10)
}
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

const issueRow = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  organisation_id: ORG,
  project_id: PROJECT,
  team_id: null,
  sequence_id: 1,
  title: `Issue ${id}`,
  description_json: null,
  description_html: null,
  description_text: null,
  priority: 'medium',
  state_id: null,
  estimate_point_id: null,
  parent_issue_id: null,
  start_date: null,
  target_date: null,
  completed_at: null,
  archived_at: null,
  created_by: VIEWER,
  updated_by: null,
  created_at: '2026-01-01T00:00:00Z',
  updated_at: null,
  deleted_at: null,
  ...overrides,
})

describe('issue concept', () => {
  it('fetches an org-scoped issue by id with its selected embeds', async () => {
    const client = createKbTestClient({
      tables: {
        issues: [issueRow('i1')],
        projects: [{ id: PROJECT, name: 'Alpha', identifier: 'ALPHA' }],
      },
    })
    const issues = createIssueModule(client)

    const issue = await issues.fetch.byId(ORG, 'i1')
    expect(issue).toMatchObject({ id: 'i1', title: 'Issue i1', project: { id: PROJECT, name: 'Alpha' } })
  })

  it('filter engine handles overdue, due-soon, no-target and text search', async () => {
    const client = createKbTestClient({
      tables: {
        issues: [
          issueRow('overdue', { title: 'Needle overdue', target_date: dateOffset(-1) }),
          issueRow('complete', { target_date: dateOffset(-1), completed_at: '2026-01-01' }),
          issueRow('soon', { target_date: dateOffset(3), description_text: 'Needle in details' }),
          issueRow('no-target', { target_date: null }),
          issueRow('far', { target_date: dateOffset(20) }),
        ],
      },
    })
    const issues = createIssueModule(client)

    expect((await issues.fetch.list(ORG, { target: 'overdue' })).map((row) => row.id)).toEqual(['overdue'])
    expect((await issues.fetch.list(ORG, { target: 'due_soon' })).map((row) => row.id)).toEqual(['soon'])
    expect((await issues.fetch.list(ORG, { target: 'no_target' })).map((row) => row.id)).toEqual(['no-target'])
    expect((await issues.fetch.list(ORG, { query: '  needle  ' })).map((row) => row.id)).toEqual(['overdue', 'soon'])
  })

  it('intersects join filters and applies project/team/state/priority filters', async () => {
    const client = createKbTestClient({
      tables: {
        issues: [
          issueRow('match', { team_id: 'team-1', state_id: 'state-1', priority: 'high' }),
          issueRow('wrong-label', { team_id: 'team-1', state_id: 'state-1', priority: 'high' }),
          issueRow('wrong-assignee', { team_id: 'team-1', state_id: 'state-1', priority: 'high' }),
          issueRow('wrong-team', { team_id: 'team-2', state_id: 'state-1', priority: 'high' }),
        ],
        issue_assignees: [
          { id: 'a1', organisation_id: ORG, issue_id: 'match', profile_id: 'alice', deleted_at: null },
          { id: 'a2', organisation_id: ORG, issue_id: 'wrong-label', profile_id: 'alice', deleted_at: null },
          { id: 'a3', organisation_id: ORG, issue_id: 'wrong-assignee', profile_id: 'bob', deleted_at: null },
        ],
        issue_labels: [
          { id: 'l1', organisation_id: ORG, issue_id: 'match', label_id: 'label-1', deleted_at: null },
          { id: 'l2', organisation_id: ORG, issue_id: 'wrong-label', label_id: 'label-2', deleted_at: null },
        ],
      },
    })
    const issues = createIssueModule(client)

    const rows = await issues.fetch.list(ORG, {
      project_id: PROJECT,
      team_id: 'team-1',
      state_id: 'state-1',
      priority: 'high',
      assignee_id: 'alice',
      label_id: 'label-1',
    })
    expect(rows.map((row) => row.id)).toEqual(['match'])

    expect(await issues.fetch.list(ORG, { assignee_id: 'alice', label_id: 'missing' })).toEqual([])
  })

  it('create trims and normalizes fields, then journals issue.created', async () => {
    const client = createKbTestClient({
      currentUser: VIEWER,
      tables: { issues: [], issue_activities: [] },
    })
    const issues = createIssueModule(client)

    const input: IssueInput = {
      organisation_id: ORG,
      project_id: PROJECT,
      title: '  New issue  ',
      priority: 'high',
      state_id: '',
      team_id: '',
      description_html: '  <p>Hi</p>  ',
      description_text: '  Hi  ',
    }
    const issue = await issues.mutations.create(input)
    await flush()

    expect(issue).toMatchObject({
      title: 'New issue',
      priority: 'high',
      state_id: null,
      team_id: null,
      description_html: '<p>Hi</p>',
      description_text: 'Hi',
    })
    expect(client.tables.issue_activities[0]).toMatchObject({ name: 'issue.created', title: 'Created issue' })
    expect((client.tables.issue_activities[0].payload as Record<string, unknown>).current).toMatchObject({
      title: 'New issue',
      priority: 'high',
    })

    // The Activity key must use the persisted result's ID — IssueInput carries no id.
    const createKeys = issues.invalidates.create(input, issue)
    expect(createKeys).toEqual([
      issueKeys.all(ORG),
      issueKeys.activities(ORG, issue.id),
      projectKeys.summary(ORG),
    ])
    expect(createKeys).not.toContainEqual(issueKeys.detail(ORG, issue.id))
  })

  it('update pre-reads then updates and journals previous/current values', async () => {
    const client = createKbTestClient({
      currentUser: VIEWER,
      tables: {
        issues: [issueRow('i1', { title: 'Before', priority: 'low', target_date: '2026-01-10' })],
        issue_activities: [],
      },
    })
    const issues = createIssueModule(client)

    const input: IssueUpdateInput = {
      id: 'i1',
      organisation_id: ORG,
      title: '  After  ',
      priority: 'high',
      state_id: '',
    }
    const updated = await issues.mutations.update(input)
    await flush()

    expect(updated).toMatchObject({ title: 'After', priority: 'high', state_id: null })
    expect(client.tables.issue_activities[0]).toMatchObject({ name: 'issue.updated', title: 'Updated issue' })
    const payload = client.tables.issue_activities[0].payload as Record<string, unknown>
    expect(payload.previous).toMatchObject({ title: 'Before', priority: 'low', target_date: '2026-01-10' })
    expect(payload.current).toMatchObject({ title: 'After', priority: 'high', state_id: null })

    // Update never refreshes Project summary: field edits cannot change the summary's
    // counts, and neither write declares the detail key (the hooks patch that entry).
    const updateKeys = issues.invalidates.update(input, updated)
    expect(updateKeys).toEqual([
      issueKeys.all(ORG),
      issueKeys.activities(ORG, updated.id),
    ])
    expect(updateKeys).not.toContainEqual(projectKeys.summary(ORG))
    expect(updateKeys).not.toContainEqual(issueKeys.detail(ORG, updated.id))
  })
})