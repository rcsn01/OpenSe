// The TypeScript-side source of truth for the shared Workflow action contract cases.
// The pgTAP block in supabase/tests/open_kb_workflow_action_config_test.sql mirrors
// these cases for the database validator; the parity test in
// ./__tests__/workflowContract.test.ts keeps the two sets in lockstep.

export type WorkflowActionContractCase = {
  id: string
  action_type: string
  config: unknown
  accepts: boolean
  error_field?: string  // required when accepts is false
}

export const workflowActionContractCases: readonly WorkflowActionContractCase[] = [
  // 63 cases copied verbatim from the pgTAP block — the parity test proves the copy
  { id: 'assign-users-duplicate-id', action_type: 'assign_users', config: { profile_ids: ['abca0000-0000-4000-8000-000000000011', 'abca0000-0000-4000-8000-000000000011'] }, accepts: true },
  { id: 'assign-users-mixed-case-uuid', action_type: 'assign_users', config: { profile_ids: ['ABCA0000-0000-4000-8000-000000000011'] }, accepts: true },
  { id: 'assign-users-not-array', action_type: 'assign_users', config: { profile_ids: 'abca0000-0000-4000-8000-000000000011' }, accepts: false, error_field: 'profile_ids' },
  { id: 'assign-users-empty-list', action_type: 'assign_users', config: { profile_ids: [] }, accepts: false, error_field: 'profile_ids' },
  { id: 'assign-users-empty-uuid', action_type: 'assign_users', config: { profile_ids: [''] }, accepts: false, error_field: 'profile_ids[0]' },
  { id: 'assign-users-malformed-profile-uuid', action_type: 'assign_users', config: { profile_ids: ['private-invalid-profile'] }, accepts: false, error_field: 'profile_ids[0]' },
  { id: 'assign-users-non-string-entry', action_type: 'assign_users', config: { profile_ids: [42] }, accepts: false, error_field: 'profile_ids[0]' },
  { id: 'assign-users-unknown-key', action_type: 'assign_users', config: { profile_ids: ['abca0000-0000-4000-8000-000000000011'], unexpected: true }, accepts: false, error_field: 'config.unexpected' },
  { id: 'assign-team-valid-uuid', action_type: 'assign_team', config: { team_id: 'abca0000-0000-4000-8000-000000000099' }, accepts: true },
  { id: 'assign-team-mixed-case-uuid', action_type: 'assign_team', config: { team_id: 'ABCA0000-0000-4000-8000-000000000099' }, accepts: true },
  { id: 'assign-team-missing-id', action_type: 'assign_team', config: {}, accepts: false, error_field: 'team_id' },
  { id: 'assign-team-empty-id', action_type: 'assign_team', config: { team_id: '' }, accepts: false, error_field: 'team_id' },
  { id: 'assign-team-malformed-id', action_type: 'assign_team', config: { team_id: 'not-a-team-uuid' }, accepts: false, error_field: 'team_id' },
  { id: 'assign-team-non-string-id', action_type: 'assign_team', config: { team_id: 42 }, accepts: false, error_field: 'team_id' },
  { id: 'assign-team-unknown-key', action_type: 'assign_team', config: { team_id: 'abca0000-0000-4000-8000-000000000099', extra: true }, accepts: false, error_field: 'config.extra' },
  { id: 'due-date-absolute-first-day', action_type: 'set_due_date', config: { mode: 'absolute', date: '0001-01-01' }, accepts: true },
  { id: 'due-date-absolute-leap-day', action_type: 'set_due_date', config: { mode: 'absolute', date: '2000-02-29' }, accepts: true },
  { id: 'due-date-absolute-last-day', action_type: 'set_due_date', config: { mode: 'absolute', date: '9999-12-31' }, accepts: true },
  { id: 'due-date-relative-zero', action_type: 'set_due_date', config: { mode: 'relative', days: 0 }, accepts: true },
  { id: 'due-date-relative-negative', action_type: 'set_due_date', config: { mode: 'relative', days: -1 }, accepts: true },
  { id: 'due-date-unsupported-mode', action_type: 'set_due_date', config: { mode: 'calendar', date: '2026-06-20' }, accepts: false, error_field: 'mode' },
  { id: 'due-date-missing-mode', action_type: 'set_due_date', config: { date: '2026-06-20' }, accepts: false, error_field: 'mode' },
  { id: 'due-date-absolute-missing-date', action_type: 'set_due_date', config: { mode: 'absolute' }, accepts: false, error_field: 'date' },
  { id: 'due-date-absolute-non-string-date', action_type: 'set_due_date', config: { mode: 'absolute', date: 20260620 }, accepts: false, error_field: 'date' },
  { id: 'due-date-year-zero', action_type: 'set_due_date', config: { mode: 'absolute', date: '0000-01-01' }, accepts: false, error_field: 'date' },
  { id: 'due-date-century-not-leap', action_type: 'set_due_date', config: { mode: 'absolute', date: '1900-02-29' }, accepts: false, error_field: 'date' },
  { id: 'due-date-impossible-day', action_type: 'set_due_date', config: { mode: 'absolute', date: '2026-02-30' }, accepts: false, error_field: 'date' },
  { id: 'due-date-invalid-format', action_type: 'set_due_date', config: { mode: 'absolute', date: '2026-2-03' }, accepts: false, error_field: 'date' },
  { id: 'due-date-timestamp', action_type: 'set_due_date', config: { mode: 'absolute', date: '2026-06-20T00:00:00Z' }, accepts: false, error_field: 'date' },
  { id: 'due-date-relative-missing-days', action_type: 'set_due_date', config: { mode: 'relative' }, accepts: false, error_field: 'days' },
  { id: 'due-date-relative-string-days', action_type: 'set_due_date', config: { mode: 'relative', days: '3' }, accepts: false, error_field: 'days' },
  { id: 'due-date-relative-fractional-days', action_type: 'set_due_date', config: { mode: 'relative', days: 1.5 }, accepts: false, error_field: 'days' },
  { id: 'due-date-days-over-integer-range', action_type: 'set_due_date', config: { mode: 'relative', days: 2147483648 }, accepts: false, error_field: 'days' },
  { id: 'due-date-days-under-integer-range', action_type: 'set_due_date', config: { mode: 'relative', days: -2147483649 }, accepts: false, error_field: 'days' },
  { id: 'due-date-absolute-unknown-key', action_type: 'set_due_date', config: { mode: 'absolute', date: '2026-06-20', days: 1 }, accepts: false, error_field: 'config.days' },
  { id: 'due-date-relative-unknown-key', action_type: 'set_due_date', config: { mode: 'relative', days: 1, date: '2026-06-20' }, accepts: false, error_field: 'config.date' },
  { id: 'comment-valid-text', action_type: 'add_comment', config: { text: 'Ready for review' }, accepts: true },
  { id: 'comment-non-ascii-whitespace', action_type: 'add_comment', config: { text: '\u00a0' }, accepts: true },
  { id: 'comment-missing-text', action_type: 'add_comment', config: {}, accepts: false, error_field: 'text' },
  { id: 'comment-ascii-whitespace-only', action_type: 'add_comment', config: { text: ' \t\n\u000b\f\r' }, accepts: false, error_field: 'text' },
  { id: 'comment-non-string-text', action_type: 'add_comment', config: { text: 12 }, accepts: false, error_field: 'text' },
  { id: 'comment-unknown-key', action_type: 'add_comment', config: { text: 'valid', silent: true }, accepts: false, error_field: 'config.silent' },
  { id: 'subtasks-valid-with-blank-draft', action_type: 'create_subtasks', config: { items: [{ title: '  ' }, { title: 'Review' }] }, accepts: true },
  { id: 'subtasks-null-optional-fields', action_type: 'create_subtasks', config: { items: [{ title: 'Review', state_id: null, priority: null }] }, accepts: true },
  { id: 'subtasks-all-valid-priorities', action_type: 'create_subtasks', config: { items: [{ title: 'None', priority: 'none' }, { title: 'Low', priority: 'low' }, { title: 'Medium', priority: 'medium' }, { title: 'High', priority: 'high' }, { title: 'Urgent', priority: 'urgent' }] }, accepts: true },
  { id: 'subtasks-tab-newline-title', action_type: 'create_subtasks', config: { items: [{ title: 'Keep' }, { title: '\tTab and newline\ncontent' }] }, accepts: true },
  { id: 'subtasks-items-not-array', action_type: 'create_subtasks', config: { items: 'not-an-array' }, accepts: false, error_field: 'items' },
  { id: 'subtasks-empty-items', action_type: 'create_subtasks', config: { items: [] }, accepts: false, error_field: 'items' },
  { id: 'subtasks-all-blank', action_type: 'create_subtasks', config: { items: [{ title: ' ' }, { title: '\t\n\u000b\f' }] }, accepts: false, error_field: 'items' },
  { id: 'subtasks-non-object-item', action_type: 'create_subtasks', config: { items: [null, { title: 'Review' }] }, accepts: false, error_field: 'items[0]' },
  { id: 'subtasks-missing-title', action_type: 'create_subtasks', config: { items: [{ priority: 'high' }] }, accepts: false, error_field: 'items[0].title' },
  { id: 'subtasks-non-string-title', action_type: 'create_subtasks', config: { items: [{ title: 2 }] }, accepts: false, error_field: 'items[0].title' },
  { id: 'subtasks-malformed-state-id', action_type: 'create_subtasks', config: { items: [{ title: 'Review', state_id: 'bad' }] }, accepts: false, error_field: 'items[0].state_id' },
  { id: 'subtasks-empty-state-id', action_type: 'create_subtasks', config: { items: [{ title: 'Review', state_id: '' }] }, accepts: false, error_field: 'items[0].state_id' },
  { id: 'subtasks-non-string-state-id', action_type: 'create_subtasks', config: { items: [{ title: 'Review', state_id: 42 }] }, accepts: false, error_field: 'items[0].state_id' },
  { id: 'subtasks-invalid-priority', action_type: 'create_subtasks', config: { items: [{ title: 'Review', priority: 'critical' }] }, accepts: false, error_field: 'items[0].priority' },
  { id: 'subtasks-non-string-priority', action_type: 'create_subtasks', config: { items: [{ title: 'Review', priority: 4 }] }, accepts: false, error_field: 'items[0].priority' },
  { id: 'subtasks-unknown-top-level-key', action_type: 'create_subtasks', config: { items: [{ title: 'Review' }], mode: 'bad' }, accepts: false, error_field: 'config.mode' },
  { id: 'subtasks-unknown-item-key', action_type: 'create_subtasks', config: { items: [{ title: 'Review', extra: true }] }, accepts: false, error_field: 'items[0].extra' },
  { id: 'unsupported-action-type', action_type: 'new_action', config: {}, accepts: false, error_field: 'action_type' },
  { id: 'config-root-null', action_type: 'add_comment', config: null, accepts: false, error_field: 'config' },
  { id: 'config-root-array', action_type: 'add_comment', config: [], accepts: false, error_field: 'config' },
  { id: 'config-root-scalar', action_type: 'add_comment', config: 42, accepts: false, error_field: 'config' },
]
