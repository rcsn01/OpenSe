// Workflow Rule action contract — the single TypeScript owner of which Workflow Rule
// action configs are valid and which field a violation is reported against, in all
// three of its forms: panel draft → RPC input (`parseWorkflowRuleInput`), action
// config (`parseWorkflowAction`), and DB row → domain object
// (`parseWorkflowRuleActionRow`).
//
// The database backstop `kb.validate_workflow_action_config`
// (supabase/migrations/20260630100000_open_kb_workflow_action_contract.sql)
// re-expresses the same shape rules in plpgsql and additionally enforces the
// referential checks (member seats, organisation/project scope, state references)
// that this module deliberately leaves behind the database seam.
//
// The shared case set that pins both implementations lives in
// ./workflowContract.cases.ts and is mirrored into the pgTAP block of
// supabase/tests/open_kb_workflow_action_config_test.sql; the parity test in
// ./__tests__/workflowContract.test.ts keeps the two sets in lockstep.

import type {
  IssueState,
  WorkflowActionConfig,
  WorkflowActionType,
  WorkflowRule,
  WorkflowRuleAction,
  WorkflowRuleActionInput,
  WorkflowRuleActionInputFor,
  WorkflowSubtaskConfigItem,
  WorkflowTriggerEvent,
} from '../types'

export const workflowActionLabels: Record<WorkflowActionType, string> = {
  assign_users: 'Assign users',
  assign_team: 'Assign team',
  set_due_date: 'Set due date',
  add_comment: 'Add comment',
  create_subtasks: 'Create subtasks',
}

export const workflowTriggerLabels: Record<WorkflowTriggerEvent, string> = {
  issue_created: 'New item',
  state_entered: 'Status entered',
}

const assertNever = (value: never): never => {
  throw new Error(`Unhandled workflow value: ${String(value)}`)
}

export const summarizeWorkflowAction = (action: WorkflowRuleAction): string => {
  switch (action.action_type) {
    case 'assign_users':
      return `${workflowActionLabels.assign_users} (${action.config.profile_ids.length})`
    case 'assign_team':
      return workflowActionLabels.assign_team
    case 'set_due_date':
      switch (action.config.mode) {
        case 'relative':
          return `Due in ${action.config.days} days`
        case 'absolute':
          return `Due on ${action.config.date}`
        default:
          return assertNever(action.config)
      }
    case 'add_comment':
      return workflowActionLabels.add_comment
    case 'create_subtasks':
      return `${workflowActionLabels.create_subtasks} (${action.config.items.length})`
    default:
      return assertNever(action)
  }
}

export const summarizeWorkflowTrigger = (rule: WorkflowRule, statesById: Map<string, IssueState>) => {
  if (rule.trigger_event === 'issue_created') {
    if (!rule.state_id) return workflowTriggerLabels.issue_created
    const state = statesById.get(rule.state_id)
    return state ? `New item in ${state.name}` : workflowTriggerLabels.issue_created
  }

  const state = rule.state_id ? statesById.get(rule.state_id) : rule.state
  return state ? `When status becomes ${state.name}` : 'When status changes'
}

export type WorkflowActionParseError = {
  field: string
  message: string
}

export type WorkflowActionParseResult =
  | { ok: true; value: WorkflowRuleActionInput }
  | { ok: false; error: WorkflowActionParseError }

export type WorkflowRuleDraftInput = {
  name: string
  trigger_event: unknown
  state_id: string | null
  actions: ReadonlyArray<{ action_type: unknown; config: unknown }>
}

export type WorkflowRuleParseResult =
  | {
      ok: true
      value: {
        name: string
        trigger_event: WorkflowTriggerEvent
        state_id: string | null
        actions: WorkflowRuleActionInput[]
      }
    }
  | { ok: false; error: WorkflowActionParseError }

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value)

const isCanonicalUuid = (value: unknown): value is string =>
  typeof value === 'string'
  && /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value)

const isAsciiWhitespaceOnly = (value: string) => {
  for (let index = 0; index < value.length; index += 1) {
    const code = value.charCodeAt(index)
    if (code !== 0x20 && (code < 0x09 || code > 0x0d)) return false
  }
  return true
}
const isPriority = (value: unknown): value is NonNullable<WorkflowSubtaskConfigItem['priority']> =>
  value === 'none' || value === 'low' || value === 'medium' || value === 'high' || value === 'urgent'

const invalid = (field: string, message: string): WorkflowActionParseResult => ({
  ok: false,
  error: { field, message },
})

const invalidKeys = (value: Record<string, unknown>, allowed: readonly string[]): string | null =>
  Object.keys(value).find((key) => !allowed.includes(key)) ?? null

const isGregorianDate = (value: unknown): value is string => {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false

  const [year, month, day] = value.split('-').map(Number)
  if (year < 1 || year > 9999 || month < 1 || month > 12) return false

  const leapYear = year % 4 === 0 && (year % 100 !== 0 || year % 400 === 0)
  const daysInMonth = [31, leapYear ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31][month - 1]
  return day >= 1 && day <= daysInMonth
}

const actionSuccess = <T extends WorkflowActionType>(
  action_type: T,
  config: WorkflowActionConfig<T>,
): { ok: true; value: WorkflowRuleActionInputFor<T> } => ({
  ok: true,
  value: { action_type, config },
})

export const parseWorkflowAction = (
  actionType: unknown,
  configValue: unknown,
): WorkflowActionParseResult => {
  if (typeof actionType !== 'string') return invalid('action_type', 'Unsupported workflow action type')
  if (!isRecord(configValue)) return invalid('config', 'Action config must be a JSON object')

  switch (actionType) {
    case 'assign_users': {
      const extraKey = invalidKeys(configValue, ['profile_ids'])
      if (extraKey) return invalid(`config.${extraKey}`, 'Unknown config field')
      if (!Array.isArray(configValue.profile_ids) || configValue.profile_ids.length === 0) {
        return invalid('profile_ids', 'Select at least one user to assign')
      }
      for (const [index, profileId] of configValue.profile_ids.entries()) {
        if (!isCanonicalUuid(profileId)) return invalid(`profile_ids[${index}]`, 'Enter a valid user ID')
      }
      return actionSuccess('assign_users', { profile_ids: configValue.profile_ids as string[] })
    }

    case 'assign_team': {
      const extraKey = invalidKeys(configValue, ['team_id'])
      if (extraKey) return invalid(`config.${extraKey}`, 'Unknown config field')
      if (typeof configValue.team_id !== 'string' || configValue.team_id.length === 0) {
        return invalid('team_id', 'Select a team to assign')
      }
      if (!isCanonicalUuid(configValue.team_id)) return invalid('team_id', 'Enter a valid team ID')
      return actionSuccess('assign_team', { team_id: configValue.team_id })
    }

    case 'set_due_date': {
      if (configValue.mode === 'absolute') {
        const extraKey = invalidKeys(configValue, ['mode', 'date'])
        if (extraKey) return invalid(`config.${extraKey}`, 'Unknown config field')
        if (!isGregorianDate(configValue.date)) return invalid('date', 'Enter a valid calendar date')
        return actionSuccess('set_due_date', { mode: 'absolute', date: configValue.date })
      }
      if (configValue.mode === 'relative') {
        const extraKey = invalidKeys(configValue, ['mode', 'days'])
        if (extraKey) return invalid(`config.${extraKey}`, 'Unknown config field')
        if (typeof configValue.days !== 'number' || !Number.isInteger(configValue.days)
          || configValue.days < -2147483648 || configValue.days > 2147483647) {
          return invalid('days', 'Enter a whole-number due date offset within the supported range')
        }
        return actionSuccess('set_due_date', { mode: 'relative', days: configValue.days })
      }
      return invalid('mode', 'Choose an absolute or relative due date')
    }

    case 'add_comment': {
      const extraKey = invalidKeys(configValue, ['text'])
      if (extraKey) return invalid(`config.${extraKey}`, 'Unknown config field')
      if (typeof configValue.text !== 'string') return invalid('text', 'Comment text must be a string')
      if (isAsciiWhitespaceOnly(configValue.text)) return invalid('text', 'Comment text is required')
      return actionSuccess('add_comment', { text: configValue.text })
    }

    case 'create_subtasks': {
      const extraKey = invalidKeys(configValue, ['items'])
      if (extraKey) return invalid(`config.${extraKey}`, 'Unknown config field')
      if (!Array.isArray(configValue.items) || configValue.items.length === 0) {
        return invalid('items', 'Add at least one subtask title')
      }

      const items: WorkflowSubtaskConfigItem[] = []
      for (const [index, itemValue] of configValue.items.entries()) {
        if (!isRecord(itemValue)) return invalid(`items[${index}]`, 'Subtask must be an object')
        const itemExtraKey = invalidKeys(itemValue, ['title', 'state_id', 'priority'])
        if (itemExtraKey) return invalid(`items[${index}].${itemExtraKey}`, 'Unknown subtask field')
        if (typeof itemValue.title !== 'string') return invalid(`items[${index}].title`, 'Subtask title must be a string')

        const item: WorkflowSubtaskConfigItem = { title: itemValue.title }
        if ('state_id' in itemValue) {
          if (itemValue.state_id !== null && !isCanonicalUuid(itemValue.state_id)) {
            return invalid(`items[${index}].state_id`, 'Enter a valid status ID or leave it empty')
          }
          item.state_id = itemValue.state_id
        }
        if ('priority' in itemValue) {
          if (itemValue.priority !== null && !isPriority(itemValue.priority)) {
            return invalid(`items[${index}].priority`, 'Choose a valid priority')
          }
          item.priority = itemValue.priority
        }
        items.push(item)
      }

      if (!items.some((item) => !isAsciiWhitespaceOnly(item.title))) {
        return invalid('items', 'Add at least one subtask title')
      }
      return actionSuccess('create_subtasks', { items })
    }

    default:
      return invalid('action_type', 'Unsupported workflow action type')
  }
}

export const parseWorkflowRuleInput = ({
  name,
  trigger_event,
  state_id,
  actions,
}: WorkflowRuleDraftInput): WorkflowRuleParseResult => {
  if (!name.trim()) return { ok: false, error: { field: 'name', message: 'Rule name is required' } }
  if (trigger_event !== 'issue_created' && trigger_event !== 'state_entered') {
    return { ok: false, error: { field: 'trigger_event', message: 'Choose a valid workflow trigger' } }
  }
  if (trigger_event === 'state_entered' && !state_id) {
    return { ok: false, error: { field: 'state_id', message: 'Select a status for this trigger' } }
  }
  if (actions.length === 0) return { ok: false, error: { field: 'actions', message: 'Add at least one action' } }

  const parsedActions: WorkflowRuleActionInput[] = []
  for (const [index, action] of actions.entries()) {
    const parsed = parseWorkflowAction(action.action_type, action.config)
    if (!parsed.ok) {
      return {
        ok: false,
        error: { ...parsed.error, field: `actions[${index}].${parsed.error.field}` },
      }
    }
    parsedActions.push({ ...parsed.value, sort_order: (index + 1) * 10 })
  }

  return {
    ok: true,
    value: { name, trigger_event, state_id, actions: parsedActions },
  }
}

// Row contract — DB row → domain object, moved verbatim from api/workflows.ts.
// Throws Error on any malformed field; the fetch layer lets that reject the whole query.
export const parseWorkflowRuleActionRow = (value: unknown): WorkflowRuleAction => {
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
