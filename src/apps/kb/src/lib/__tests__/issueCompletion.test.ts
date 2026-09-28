import { describe, expect, it } from 'vitest'
import type { Issue, IssueState } from '../../types'
import { isIssueComplete } from '../issueCompletion'

const state = (groupKey: string): IssueState => ({
  id: `state-${groupKey}`,
  organisation_id: 'org-1',
  project_id: 'project-1',
  name: 'Started',
  group_key: groupKey,
  color: '#64748b',
  sort_order: 1,
  is_default: false,
})

const baseIssue = {
  id: 'issue-1',
  organisation_id: 'org-1',
  project_id: 'project-1',
  completed_at: null,
} as const

const issue = (overrides: Partial<Issue>): Issue => ({
  team_id: null,
  sequence_id: 1,
  title: 'Issue',
  description_json: { type: 'doc' },
  description_html: null,
  description_text: null,
  priority: 'medium' as const,
  state_id: null,
  estimate_point_id: null,
  parent_issue_id: null,
  start_date: null,
  target_date: null,
  archived_at: null,
  created_by: null,
  updated_by: null,
  created_at: '2026-06-01T00:00:00.000Z',
  updated_at: null,
  deleted_at: null,
  ...baseIssue,
  ...overrides,
})

describe('isIssueComplete', () => {
  it('is true when completed_at is set', () => {
    expect(isIssueComplete(issue({ completed_at: '2026-06-02T00:00:00.000Z' }))).toBe(true)
  })

  it('is true when the row state is in the completed group', () => {
    expect(isIssueComplete(issue({ state: state('completed') }))).toBe(true)
  })

  it('is false when neither completed_at nor a completed state is present', () => {
    expect(isIssueComplete(issue({ state: state('started') }))).toBe(false)
    expect(isIssueComplete(issue({ state: null }))).toBe(false)
  })

  it('composes with the draft-state variant to reproduce today\u2019s :278 truth table', () => {
    const states = [state('started'), { ...state('completed'), id: 'state-done', name: 'Done' }]
    const draftIsComplete = (row: Issue, stateId: string) =>
      isIssueComplete(row) || Boolean(stateId && states.find((s) => s.id === stateId)?.group_key === 'completed')

    // Row incomplete, draft state not completed → false (today: Boolean(null || undefined || (stateId && false)))
    expect(draftIsComplete(issue({ state: state('started') }), 'state-started')).toBe(false)
    // Row incomplete, draft state points at the completed state → true
    expect(draftIsComplete(issue({ state: state('started') }), 'state-done')).toBe(true)
    // Row already complete via state → true regardless of draft
    expect(draftIsComplete(issue({ state: state('completed') }), 'state-started')).toBe(true)
    // Row already complete via completed_at, no draft state → true
    expect(draftIsComplete(issue({ completed_at: '2026-06-02T00:00:00.000Z' }), '')).toBe(true)
  })
})