import { describe, expect, it } from 'vitest'
import { createKbTestClient } from './kbTestClient'
import { createWorkflowsModule } from '../workflows'
import type { KbResult } from '../client'

const ORG = '11110000-0000-4000-8000-000000000002'
const PROJECT = '11110000-0000-4000-8000-000000000003'
const RULE_ID = '11110000-0000-4000-8000-000000000001'

const ruleRow = (overrides: Record<string, unknown> = {}) => ({
  id: RULE_ID,
  organisation_id: ORG,
  project_id: PROJECT,
  name: 'Triage',
  trigger_event: 'issue_created',
  state_id: null,
  enabled: true,
  sort_order: 10,
  created_at: '2026-06-20T00:00:00.000Z',
  updated_at: null,
  deleted_at: null,
  state: null,
  ...overrides,
})

const actionRow = (id: string, overrides: Record<string, unknown> = {}) => ({
  id,
  organisation_id: ORG,
  project_id: PROJECT,
  rule_id: RULE_ID,
  action_type: 'add_comment',
  config: { text: 'valid' },
  sort_order: 10,
  created_at: '2026-06-20T00:00:00.000Z',
  updated_at: null,
  deleted_at: null,
  ...overrides,
})

describe('workflows concept', () => {
  it('fetch.project parses rules with grouped, sorted actions and the state embed', async () => {
    const client = createKbTestClient({
      tables: {
        workflow_rules: [
          ruleRow({ id: 'r2', name: 'Second', sort_order: 20, created_at: '2026-06-20T00:00:00.000Z' }),
          ruleRow({ id: 'r1', name: 'First', sort_order: 20, created_at: '2026-06-19T00:00:00.000Z', state_id: 's1' }),
          ruleRow({ id: 'r3', name: 'Deleted', deleted_at: '2026-06-21T00:00:00.000Z' }),
          ruleRow({ id: 'r4', name: 'Other org', organisation_id: '11110000-0000-4000-8000-000000000009' }),
        ],
        workflow_rule_actions: [
          actionRow('a1', { rule_id: 'r1', sort_order: 20, action_type: 'assign_users', config: { profile_ids: [ORG] } }),
          actionRow('a2', { rule_id: 'r1', sort_order: 10 }),
          actionRow('a3', { rule_id: 'r2' }),
          actionRow('a4', { rule_id: 'r1', deleted_at: '2026-06-21T00:00:00.000Z' }),
        ],
        states: [
          {
            id: 's1', organisation_id: ORG, project_id: PROJECT, name: 'Todo', group_key: 'backlog',
            color: '#fff', sort_order: 1, is_default: true,
          },
        ],
      },
    })
    const workflows = createWorkflowsModule(client)

    const rules = await workflows.fetch.project(ORG, PROJECT)
    expect(rules.map((rule) => rule.id)).toEqual(['r1', 'r2'])
    expect(rules[0].state).toMatchObject({ id: 's1', name: 'Todo' })
    expect(rules[0].actions.map((action) => action.id)).toEqual(['a2', 'a1'])
    expect(rules[1].actions.map((action) => action.id)).toEqual(['a3'])
  })

  it('rejects the complete project query when an action config is malformed', async () => {
    const client = createKbTestClient({
      tables: {
        workflow_rules: [ruleRow()],
        workflow_rule_actions: [
          actionRow('11110000-0000-4000-8000-000000000004'),
          actionRow('11110000-0000-4000-8000-000000000005', {
            action_type: 'assign_users',
            config: { profile_ids: ['private-invalid-id'] },
            sort_order: 20,
          }),
        ],
      },
    })
    const workflows = createWorkflowsModule(client)

    const error = await workflows.fetch.project(ORG, PROJECT).then(
      () => null,
      (reason: unknown) => reason,
    )

    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toMatch(/workflow action .*profile_ids\[0\]/i)
    expect((error as Error).message).not.toContain('private-invalid-id')
  })

  it('writes flow through the three rule RPCs with the expected payloads', async () => {
    const calls: Record<string, Record<string, unknown>[]> = {}
    const capture = (fn: string) => (args?: Record<string, unknown>): KbResult<unknown> => {
      ;(calls[fn] ??= []).push(args ?? {})
      return { data: null, error: null }
    }
    const client = createKbTestClient({
      rpcHandlers: {
        create_workflow_rule: capture('create_workflow_rule'),
        update_workflow_rule: capture('update_workflow_rule'),
        delete_workflow_rule: capture('delete_workflow_rule'),
      },
    })
    const workflows = createWorkflowsModule(client)

    await workflows.mutations.create({
      organisation_id: ORG,
      project_id: PROJECT,
      name: '  Triage  ',
      trigger_event: 'issue_created',
      actions: [{ action_type: 'add_comment', config: { text: 'Hello' } }],
    })
    expect(calls['create_workflow_rule']).toEqual([
      {
        p_input: {
          organisation_id: ORG,
          project_id: PROJECT,
          name: 'Triage',
          trigger_event: 'issue_created',
          state_id: null,
          enabled: true,
          sort_order: 0,
          actions: [{ action_type: 'add_comment', config: { text: 'Hello' } }],
        },
      },
    ])

    await workflows.mutations.update({
      id: RULE_ID,
      organisation_id: ORG,
      project_id: PROJECT,
      name: '  Renamed  ',
      state_id: '',
      actions: [{ action_type: 'add_comment', config: { text: 'Updated' } }],
    })
    expect(calls['update_workflow_rule']).toEqual([
      {
        p_input: {
          id: RULE_ID,
          organisation_id: ORG,
          project_id: PROJECT,
          name: 'Renamed',
          state_id: null,
          actions: [{ action_type: 'add_comment', config: { text: 'Updated' } }],
        },
      },
    ])

    await workflows.mutations.delete({ organisationId: ORG, projectId: PROJECT, ruleId: RULE_ID })
    expect(calls['delete_workflow_rule']).toEqual([
      {
        p_input: {
          organisation_id: ORG,
          project_id: PROJECT,
          rule_id: RULE_ID,
        },
      },
    ])

    await expect(workflows.mutations.create({ organisation_id: ORG, project_id: PROJECT, name: 'X', trigger_event: 'issue_created', actions: [] })).resolves.toBeUndefined()
  })

  it('invalidates return exactly the arrays the hooks invalidated before the migration', () => {
    const client = createKbTestClient()
    const workflows = createWorkflowsModule(client)

    expect(
      workflows.invalidates.create({
        organisation_id: ORG,
        project_id: PROJECT,
        name: 'Triage',
        trigger_event: 'issue_created',
        actions: [],
      }),
    ).toEqual([['open-kb', 'workflows', ORG, PROJECT]])

    expect(workflows.invalidates.update({ id: RULE_ID, organisation_id: ORG, project_id: PROJECT })).toEqual([
      ['open-kb', 'workflows', ORG, PROJECT],
    ])

    expect(workflows.invalidates.delete({ organisationId: ORG, projectId: PROJECT, ruleId: RULE_ID })).toEqual([
      ['open-kb', 'workflows', ORG, PROJECT],
    ])
  })
})