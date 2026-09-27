// @vitest-environment node
/// <reference types="node" />

import { readFileSync } from 'node:fs'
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

type SharedActionCase = {
  id: string
  action_type: string
  config: unknown
  accepts: boolean
  error_field?: string
}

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

  it('shares action-shape cases with the PostgreSQL contract test', () => {
    const sql = readFileSync(
      new URL('../../../../../../supabase/tests/open_kb_workflow_action_config_test.sql', import.meta.url),
      'utf8',
    )
    const caseBlocks = [...sql.matchAll(
      /v_shared_action_contract_cases\s+CONSTANT\s+JSONB\s*:=\s*\$workflow_action_contract_cases\$([\s\S]*?)\$workflow_action_contract_cases\$::JSONB/g,
    )]

    if (caseBlocks.length !== 1) {
      throw new Error(`Expected exactly one workflow action contract JSON block, found ${caseBlocks.length}`)
    }

    let cases: SharedActionCase[]
    try {
      const parsed: unknown = JSON.parse(caseBlocks[0][1])
      if (!Array.isArray(parsed)) throw new Error('the value must be a JSON array')
      cases = parsed as SharedActionCase[]
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error)
      throw new Error(`Could not parse $workflow_action_contract_cases$: ${message}`)
    }

    const caseIds = cases.map(({ id }) => id)
    expect(caseIds.every((id) => typeof id === 'string' && id.trim().length > 0)).toBe(true)
    expect(new Set(caseIds).size).toBe(caseIds.length)

    for (const testCase of cases) {
      const result = parseWorkflowAction(testCase.action_type, testCase.config)
      expect(result.ok, testCase.id).toBe(testCase.accepts)
      if (result.ok) {
        expect(result.value.action_type, testCase.id).toBe(testCase.action_type)
        expect(result.value.config, testCase.id).toEqual(testCase.config)
        expect(result.value.config, testCase.id).not.toHaveProperty('action_type')
      } else {
        expect(typeof testCase.error_field, `${testCase.id} requires an error_field`).toBe('string')
        expect(result.error.field, testCase.id).toBe(testCase.error_field)
      }
    }
  })

  it('accepts a shape-valid subtask state ID without resolving it', () => {
    expect(parseWorkflowAction('create_subtasks', {
      items: [{ title: 'Review', state_id: STATE_ID, priority: 'high' }],
    })).toEqual({
      ok: true,
      value: {
        action_type: 'create_subtasks',
        config: { items: [{ title: 'Review', state_id: STATE_ID, priority: 'high' }] },
      },
    })
  })

  it('rejects a non-string action type in the parser', () => {
    expect(parseWorkflowAction(null, {})).toMatchObject({
      ok: false,
      error: { field: 'action_type' },
    })
  })

  it('accepts PostgreSQL integer endpoints in the TypeScript parser', () => {
    for (const days of [-2147483648, 2147483647]) {
      expect(parseWorkflowAction('set_due_date', { mode: 'relative', days })).toMatchObject({
        ok: true,
        value: { config: { mode: 'relative', days } },
      })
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
