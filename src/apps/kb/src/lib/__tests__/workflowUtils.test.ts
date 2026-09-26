import { describe, expect, it } from 'vitest'
import {
  parseWorkflowAction,
  parseWorkflowRuleInput,
  summarizeWorkflowAction,
  summarizeWorkflowTrigger,
} from '../workflowUtils'
import type {
  IssueState,
  WorkflowActionConfig,
  WorkflowActionType,
  WorkflowRule,
  WorkflowRuleActionFor,
} from '../../types'

const ORG_ID = '11110000-0000-4000-8000-000000000001'
const PROJECT_ID = '11110000-0000-4000-8000-000000000002'
const RULE_ID = '11110000-0000-4000-8000-000000000003'
const USER_ID = '11110000-0000-4000-8000-000000000004'
const TEAM_ID = '11110000-0000-4000-8000-000000000005'
const STATE_ID = '11110000-0000-4000-8000-000000000006'

const state = (id: string, name: string): IssueState => ({
  id,
  organisation_id: ORG_ID,
  project_id: PROJECT_ID,
  name,
  group_key: 'started',
  color: '#2563eb',
  sort_order: 10,
  is_default: false,
})

const action = <T extends WorkflowActionType>(
  action_type: T,
  config: WorkflowActionConfig<T>,
): WorkflowRuleActionFor<T> => ({
  id: '11110000-0000-4000-8000-000000000007',
  organisation_id: ORG_ID,
  project_id: PROJECT_ID,
  rule_id: RULE_ID,
  action_type,
  config,
  sort_order: 10,
  created_at: '2026-06-20T00:00:00.000Z',
  updated_at: null,
  deleted_at: null,
})

const rule = (overrides: Partial<WorkflowRule>): WorkflowRule => ({
  id: RULE_ID,
  organisation_id: ORG_ID,
  project_id: PROJECT_ID,
  name: 'Triage',
  trigger_event: 'state_entered',
  state_id: STATE_ID,
  enabled: true,
  sort_order: 10,
  created_at: '2026-06-20T00:00:00.000Z',
  updated_at: null,
  deleted_at: null,
  actions: [],
  ...overrides,
})

describe('workflowUtils', () => {
  it('summarizes workflow triggers', () => {
    const statesById = new Map([[STATE_ID, state(STATE_ID, 'In Progress')]])

    expect(summarizeWorkflowTrigger(rule({ trigger_event: 'issue_created', state_id: null }), statesById)).toBe('New item')
    expect(summarizeWorkflowTrigger(rule({ trigger_event: 'issue_created', state_id: STATE_ID }), statesById)).toBe('New item in In Progress')
    expect(summarizeWorkflowTrigger(rule({ trigger_event: 'state_entered', state_id: STATE_ID }), statesById)).toBe('When status becomes In Progress')
  })

  it('summarizes every action type and preserves configured counts', () => {
    expect(summarizeWorkflowAction(action('assign_users', { profile_ids: [USER_ID, USER_ID] }))).toBe('Assign users (2)')
    expect(summarizeWorkflowAction(action('assign_team', { team_id: TEAM_ID }))).toBe('Assign team')
    expect(summarizeWorkflowAction(action('set_due_date', { mode: 'relative', days: -5 }))).toBe('Due in -5 days')
    expect(summarizeWorkflowAction(action('set_due_date', { mode: 'absolute', date: '2026-06-20' }))).toBe('Due on 2026-06-20')
    expect(summarizeWorkflowAction(action('add_comment', { text: 'Ready' }))).toBe('Add comment')
    expect(summarizeWorkflowAction(action('create_subtasks', { items: [{ title: 'One' }, { title: '  ' }] }))).toBe('Create subtasks (2)')
  })

  it('parses and preserves each supported action config shape', () => {
    const validCases: Array<[WorkflowActionType, unknown]> = [
      ['assign_users', { profile_ids: [USER_ID, USER_ID] }],
      ['assign_team', { team_id: TEAM_ID }],
      ['set_due_date', { mode: 'absolute', date: '2026-06-20' }],
      ['set_due_date', { mode: 'relative', days: -3 }],
      ['add_comment', { text: 'Ready for review' }],
      ['create_subtasks', { items: [{ title: '  ' }, { title: 'Review', state_id: STATE_ID, priority: 'high' }] }],
      ['create_subtasks', { items: [{ title: 'Review', state_id: null, priority: null }] }],
      ['create_subtasks', { items: [{ title: 'Tab\tand newline\ncontent' }] }],
    ]

    for (const [type, config] of validCases) {
      const result = parseWorkflowAction(type, config)
      expect(result.ok, `${type}: ${JSON.stringify(config)}`).toBe(true)
      if (result.ok) {
        expect(result.value.action_type).toBe(type)
        expect(result.value.config).toEqual(config)
        expect(result.value.config).not.toHaveProperty('action_type')
      }
    }
  })

  it('accepts PostgreSQL integer endpoints in the TypeScript parser', () => {
    for (const days of [-2147483648, 2147483647]) {
      expect(parseWorkflowAction('set_due_date', { mode: 'relative', days })).toMatchObject({
        ok: true,
        value: { config: { mode: 'relative', days } },
      })
    }
  })

  it('rejects malformed roots, keys, and action types with field-specific errors', () => {
    const invalidCases: Array<[unknown, unknown, string]> = [
      ['assign_users', null, 'config'],
      ['assign_users', [], 'config'],
      ['assign_users', { profile_ids: [USER_ID], unexpected: true }, 'config.unexpected'],
      ['assign_users', { profile_ids: [] }, 'profile_ids'],
      ['assign_users', { profile_ids: ['not-a-profile-uuid'] }, 'profile_ids[0]'],
      ['assign_team', { team_id: '' }, 'team_id'],
      ['assign_team', { team_id: 'not-a-team-uuid' }, 'team_id'],
      ['assign_team', { team_id: USER_ID, extra: true }, 'config.extra'],
      ['set_due_date', { mode: 'unknown', date: '2026-06-20' }, 'mode'],
      ['set_due_date', { mode: 'absolute', date: '2026-06-20', days: 1 }, 'config.days'],
      ['set_due_date', { mode: 'absolute', date: 20260620 }, 'date'],
      ['set_due_date', { mode: 'relative', days: '3' }, 'days'],
      ['set_due_date', { mode: 'relative', days: 1.5 }, 'days'],
      ['set_due_date', { mode: 'relative', days: 2147483648 }, 'days'],
      ['set_due_date', { mode: 'relative', days: -2147483649 }, 'days'],
      ['add_comment', { text: ' \t\n\v\f\r' }, 'text'],
      ['add_comment', { text: 12 }, 'text'],
      ['create_subtasks', { items: [] }, 'items'],
      ['create_subtasks', { items: [{ title: '\t\n\v\f' }] }, 'items'],
      ['create_subtasks', { items: [null, { title: 'Valid' }] }, 'items[0]'],
      ['create_subtasks', { items: [{ title: 'Valid' }, { title: 2 }] }, 'items[1].title'],
      ['create_subtasks', { items: [{ title: 'Valid', extra: true }] }, 'items[0].extra'],
      ['create_subtasks', { items: [{ title: 'Valid', state_id: 'not-a-state-uuid' }] }, 'items[0].state_id'],
      ['create_subtasks', { items: [{ title: 'Valid', priority: 'critical' }] }, 'items[0].priority'],
      ['new_action', {} , 'action_type'],
    ]

    for (const [type, config, field] of invalidCases) {
      const result = parseWorkflowAction(type, config)
      expect(result.ok, `${String(type)}: ${JSON.stringify(config)}`).toBe(false)
      if (!result.ok) expect(result.error.field).toBe(field)
    }
  })

  it('checks exact Gregorian dates and the four-digit year range', () => {
    for (const date of ['0001-01-01', '2000-02-29', '9999-12-31']) {
      expect(parseWorkflowAction('set_due_date', { mode: 'absolute', date }).ok).toBe(true)
    }

    for (const date of ['0000-01-01', '1900-02-29', '2026-02-29', '2026-02-30', '2026-2-03', '2026-06-20T00:00:00Z']) {
      const result = parseWorkflowAction('set_due_date', { mode: 'absolute', date })
      expect(result.ok, date).toBe(false)
      if (!result.ok) expect(result.error.field).toBe('date')
    }
  })

  it('validates rule fields and returns the parsed ordered actions for saving', () => {
    expect(parseWorkflowRuleInput({
      name: '',
      trigger_event: 'state_entered',
      state_id: STATE_ID,
      actions: [{ action_type: 'add_comment', config: { text: 'Hello' } }],
    })).toMatchObject({ ok: false, error: { field: 'name' } })

    expect(parseWorkflowRuleInput({
      name: 'Rule',
      trigger_event: 'state_entered',
      state_id: null,
      actions: [{ action_type: 'add_comment', config: { text: 'Hello' } }],
    })).toMatchObject({ ok: false, error: { field: 'state_id' } })

    expect(parseWorkflowRuleInput({
      name: 'Rule',
      trigger_event: 'issue_created',
      state_id: null,
      actions: [],
    })).toMatchObject({ ok: false, error: { field: 'actions' } })

    const parsed = parseWorkflowRuleInput({
      name: ' Rule ',
      trigger_event: 'issue_created',
      state_id: STATE_ID,
      actions: [
        { action_type: 'add_comment', config: { text: 'Ready' } },
        { action_type: 'set_due_date', config: { mode: 'relative', days: 2 } },
      ],
    })

    expect(parsed).toEqual({
      ok: true,
      value: {
        name: ' Rule ',
        trigger_event: 'issue_created',
        state_id: STATE_ID,
        actions: [
          { action_type: 'add_comment', config: { text: 'Ready' }, sort_order: 10 },
          { action_type: 'set_due_date', config: { mode: 'relative', days: 2 }, sort_order: 20 },
        ],
      },
    })
  })
})
