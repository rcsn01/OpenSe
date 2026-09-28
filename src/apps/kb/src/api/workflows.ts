// Workflow rules (tables workflow_rules / workflow_rule_actions; writes go through
// the create/update/delete_workflow_rule RPCs) — the per-project automation rules
// (plan §3.7 recipe).
import { parseWorkflowRuleActionRow } from '../lib/workflowContract'
import type { KbClient } from './client'
import { liveRows, normalizeSingle, scoped, unwrap } from './runtime'
import { workflowKeys } from './workflows/kbKeys'
import type {
  IssueState,
  WorkflowRule,
  WorkflowRuleAction,
  WorkflowRuleInput,
  WorkflowRuleUpdateInput,
} from '../types'

const WORKFLOW_RULE_SELECT = `
  id,
  organisation_id,
  project_id,
  name,
  trigger_event,
  state_id,
  enabled,
  sort_order,
  created_at,
  updated_at,
  deleted_at,
  state:states(id, organisation_id, project_id, name, group_key, color, sort_order, is_default)
`

const WORKFLOW_RULE_ACTION_SELECT = `
  id,
  organisation_id,
  project_id,
  rule_id,
  action_type,
  config,
  sort_order,
  created_at,
  updated_at,
  deleted_at
`

type WorkflowRuleRow = Omit<WorkflowRule, 'state' | 'actions'> & {
  state?: IssueState | IssueState[] | null
}

const normalizeWorkflowRule = (row: WorkflowRuleRow, actions: WorkflowRuleAction[]): WorkflowRule => ({
  ...row,
  state: normalizeSingle(row.state),
  actions,
})

export const createWorkflowsModule = (client: KbClient) => {
  const keys = {
    project: workflowKeys.project,
  }

  const fetch = {
    project: async (organisationId: string, projectId: string): Promise<WorkflowRule[]> => {
      const ruleRows = (await unwrap(
        liveRows(
          scoped(client.from('workflow_rules').select(WORKFLOW_RULE_SELECT), organisationId).eq('project_id', projectId),
        )
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true }),
      )) as unknown as WorkflowRuleRow[]
      if (ruleRows.length === 0) return []

      const ruleIds = ruleRows.map((rule) => rule.id)
      const actions = (await unwrap(
        liveRows(
          scoped(client.from('workflow_rule_actions').select(WORKFLOW_RULE_ACTION_SELECT), organisationId)
            .eq('project_id', projectId)
            .in('rule_id', ruleIds),
        )
          .order('sort_order', { ascending: true })
          .order('created_at', { ascending: true }),
      )) as unknown

      if (actions !== null && actions !== undefined && !Array.isArray(actions)) {
        throw new Error('Invalid workflow actions response: expected an array')
      }

      const parsedActions = ((actions ?? []) as unknown[]).map(parseWorkflowRuleActionRow)
      const actionsByRuleId = new Map<string, WorkflowRuleAction[]>()
      parsedActions.forEach((action) => {
        const existing = actionsByRuleId.get(action.rule_id) ?? []
        existing.push(action)
        actionsByRuleId.set(action.rule_id, existing)
      })

      return ruleRows.map((rule) => normalizeWorkflowRule(rule, actionsByRuleId.get(rule.id) ?? []))
    },
  }

  const mutations = {
    create: async (input: WorkflowRuleInput): Promise<void> => {
      const { error } = await client.rpc('create_workflow_rule', {
        p_input: {
          organisation_id: input.organisation_id,
          project_id: input.project_id,
          name: input.name.trim(),
          trigger_event: input.trigger_event,
          state_id: input.state_id ?? null,
          enabled: input.enabled ?? true,
          sort_order: input.sort_order ?? 0,
          actions: input.actions,
        },
      })

      if (error) throw error
    },
    update: async ({
      id,
      organisation_id,
      project_id,
      actions,
      ...input
    }: WorkflowRuleUpdateInput): Promise<void> => {
      const p_input: Record<string, unknown> = {
        id,
        organisation_id,
        project_id,
        ...input,
      }

      if (input.name !== undefined) p_input.name = input.name.trim()
      if (input.state_id !== undefined) p_input.state_id = input.state_id || null
      if (actions !== undefined) p_input.actions = actions

      const { error } = await client.rpc('update_workflow_rule', { p_input })
      if (error) throw error
    },
    delete: async ({
      organisationId,
      projectId,
      ruleId,
    }: {
      organisationId: string
      projectId: string
      ruleId: string
    }): Promise<void> => {
      const { error } = await client.rpc('delete_workflow_rule', {
        p_input: {
          organisation_id: organisationId,
          project_id: projectId,
          rule_id: ruleId,
        },
      })

      if (error) throw error
    },
  }

  const invalidates = {
    create: (input: WorkflowRuleInput) => [workflowKeys.project(input.organisation_id, input.project_id)],
    update: (input: WorkflowRuleUpdateInput) => [
      workflowKeys.project(input.organisation_id, input.project_id),
    ],
    delete: (input: { organisationId: string; projectId: string; ruleId: string }) => [
      workflowKeys.project(input.organisationId, input.projectId),
    ],
  }

  return { keys, fetch, mutations, invalidates }
}