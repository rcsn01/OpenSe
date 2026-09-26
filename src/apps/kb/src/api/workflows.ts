import { parseWorkflowAction } from '../lib/workflowUtils'
import { db } from '../supabaseClient'
import type {
  IssueState,
  WorkflowRule,
  WorkflowRuleAction,
  WorkflowRuleInput,
  WorkflowRuleUpdateInput,
} from '../types'

const workflowRuleSelect = `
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

const workflowRuleActionSelect = `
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

const normalizeSingle = <T,>(value: T | T[] | null | undefined): T | null => {
  if (!value) return null
  return Array.isArray(value) ? (value[0] ?? null) : value
}

type WorkflowRuleRow = Omit<WorkflowRule, 'state' | 'actions'> & {
  state?: IssueState | IssueState[] | null
}

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const parseWorkflowRuleActionRow = (value: unknown): WorkflowRuleAction => {
  if (!isRecord(value)) throw new Error('Invalid workflow action response: expected an object')

  const parsed = parseWorkflowAction(value.action_type, value.config)
  const actionId = typeof value.id === 'string' ? value.id : 'unknown'
  if (!parsed.ok) {
    throw new Error(`Invalid workflow action ${actionId}: ${parsed.error.field} (${parsed.error.message})`)
  }

  if (typeof value.id !== 'string'
    || typeof value.organisation_id !== 'string'
    || typeof value.project_id !== 'string'
    || typeof value.rule_id !== 'string'
    || typeof value.sort_order !== 'number'
    || !Number.isInteger(value.sort_order)
    || typeof value.created_at !== 'string'
    || (value.updated_at !== null && typeof value.updated_at !== 'string')
    || (value.deleted_at !== null && typeof value.deleted_at !== 'string')) {
    throw new Error(`Invalid workflow action ${actionId}: malformed row fields`)
  }

  return {
    id: value.id,
    organisation_id: value.organisation_id,
    project_id: value.project_id,
    rule_id: value.rule_id,
    sort_order: value.sort_order,
    created_at: value.created_at,
    updated_at: value.updated_at,
    deleted_at: value.deleted_at,
    ...parsed.value,
  }
}

const normalizeWorkflowRule = (row: WorkflowRuleRow, actions: WorkflowRuleAction[]): WorkflowRule => ({
  ...row,
  state: normalizeSingle(row.state),
  actions,
})

export const fetchProjectWorkflowRules = async (
  organisationId: string,
  projectId: string,
): Promise<WorkflowRule[]> => {
  const { data: rules, error: rulesError } = await db
    .from('workflow_rules')
    .select(workflowRuleSelect)
    .eq('organisation_id', organisationId)
    .eq('project_id', projectId)
    .is('deleted_at', null)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true })

  if (rulesError) throw rulesError

  const ruleRows = (rules ?? []) as unknown as WorkflowRuleRow[]
  if (ruleRows.length === 0) return []

  const ruleIds = ruleRows.map((rule) => rule.id)
  const { data: actions, error: actionsError } = await db
    .from('workflow_rule_actions')
    .select(workflowRuleActionSelect)
    .eq('organisation_id', organisationId)
    .eq('project_id', projectId)
    .in('rule_id', ruleIds)
    .is('deleted_at', null)
    .order('sort_order', { ascending: true })
    .order('created_at', { ascending: true })

  if (actionsError) throw actionsError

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
}

export const createWorkflowRule = async (input: WorkflowRuleInput): Promise<void> => {
  const { error } = await db.rpc('create_workflow_rule', {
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
}

export const updateWorkflowRule = async ({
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

  const { error } = await db.rpc('update_workflow_rule', { p_input })
  if (error) throw error
}

export const deleteWorkflowRule = async ({
  organisationId,
  projectId,
  ruleId,
}: {
  organisationId: string
  projectId: string
  ruleId: string
}): Promise<void> => {
  const { error } = await db.rpc('delete_workflow_rule', {
    p_input: {
      organisation_id: organisationId,
      project_id: projectId,
      rule_id: ruleId,
    },
  })

  if (error) throw error
}
