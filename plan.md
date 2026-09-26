# Implementation plan: deepen the Open-KB workflow action contract

**Status:** Implemented and verified against the local Supabase stack. The migration has not been verified against deployment data.

## Recommendation

Deepen the module that defines and executes a workflow action around one explicit `action_type` plus `config` contract, including the row's parent-rule scope and any referenced profile/status scope. Keep the current JSONB storage format and atomic create/update/delete RPCs. Make Postgres the enforcement seam because it runs the issue triggers and authenticated users also have RLS-governed direct write access to `kb.workflow_rule_actions`. Keep a TypeScript parser for editor feedback and safe reads, but do not treat client validation as the authority.

No open decisions remain; the plan fixes these boundaries.

## Why this needs work

- `src/apps/kb/src/types/index.ts:180-185` defines `WorkflowActionConfig` as a union that embeds `action_type` inside the config. The persisted shape stores `action_type` in its own column. `WorkflowRuleAction.config` and `WorkflowRuleActionInput.config` instead use `Record<string, unknown>` at lines 193 and 218.
- `src/apps/kb/src/lib/workflowUtils.ts:56-100` validates a handful of editor fields, but it does not validate UUIDs, calendar dates, integer ranges, unknown config keys, or all nested subtask values.
- `src/apps/kb/src/components/projects/ProjectWorkflowPanel.tsx:41,71-77,336-347` keeps draft config generic and sends it after partial validation.
- `supabase/migrations/20260620090020_open_kb_extended_tables_indexes.sql:518-533` constrains `action_type` to five values but leaves `config` as unconstrained JSONB.
- `supabase/migrations/20260630090000_open_kb_atomic_workflow_rule_writes.sql:42-62,124-152` writes action config unchanged. The RPCs guarantee atomic rule/action writes, not valid action config.
- Authenticated callers have insert/update grants on `kb.workflow_rule_actions`; the RLS policies at `supabase/migrations/20260620090050_open_kb_workflow_rls.sql:153-183` check project access and `projects.edit`, but do not validate config shape. An RPC-only check would leave direct table writes outside the contract.
- `kb.apply_workflow_action` at `supabase/migrations/20260620090030_open_kb_functions_triggers.sql:700-841` reads arbitrary JSON and casts UUID/date values while applying side effects. `kb.run_issue_workflow_rules` calls it for both issue creation and state entry, then rethrows errors at lines 974-978. A bad value can therefore abort the issue write that fired the trigger.
- Both functions are `SECURITY DEFINER`, the `kb` schema is exposed in `supabase/config.toml`, and the workflow migration does not revoke their default execute grants. The schema-invariants test already rejects `SECURITY DEFINER` functions callable by `anon` or `authenticated`; the workflow executor and trigger function currently violate that check. The new migration must close that internal-function exposure, not leave the validator reachable through the executor.
- The executor trims subtask titles and skips blank ones. A null subtask `state_id` stays SQL NULL; no issue trigger assigns the project default. A missing or null subtask `priority` inherits the parent issue's priority. Invalid priorities currently become `none`.
- `supabase/tests/open_kb_workflow_rule_persistence_test.sql` tests atomic persistence, scoping, and permissions. It does not exercise the five action effects through issue triggers. `src/apps/kb/src/lib/__tests__/workflowUtils.test.ts` covers summaries and a small portion of form validation.

There is no `CONTEXT.md` or `docs/adr/` in the repository. This plan uses the existing domain terms `WorkflowRule`, `WorkflowRuleAction`, `Issue`, and `IssueState`; it introduces no new domain term.

## Decisions

1. **Scope.** Limit this work to the config contract from authoring through execution. Keep the already-atomic create/update/delete RPCs as-is except for tests that prove invalid action config rolls back their writes. Do not refactor trigger selection or persistence architecture.
2. **Authoritative enforcement.** Postgres owns the final decision. The editor parser gives immediate feedback, but all database write paths, including direct authenticated table writes, must enforce the same accepted shape.
3. **Config representation.** Keep `action_type` in the action row and keep JSONB as the config representation. Model the relationship as a TypeScript discriminated union keyed by the row's `action_type`; config itself does not repeat that key. Reject unknown config fields so misspellings do not become silent no-ops.
4. **Failure behavior.** Reject malformed config before it is stored. Validate again immediately before execution as a guard for pre-existing or privileged writes. Keep the current transaction behavior: a runtime error is rethrown and rolls back the triggering issue write. Do not silently skip a bad action or swallow errors.
5. **Existing rows.** Audit active rows as part of the migration. If any active config is invalid, stop the migration and report the rule/action identifiers and action type. Do not silently rewrite or delete workflow data. Repair it deliberately, then retry.
6. **Test seam.** Test TypeScript parsing through its exported function and database behavior through Postgres. Keep browser tests for editor behavior and payloads; do not build an in-memory substitute for trigger execution.
7. **Dependencies and scope control.** Add no validation dependency or generated schema system. Keep table RLS, atomic write RPCs, action ordering, trigger selection, and issue activity behavior unchanged. Add only the scoped reads needed to verify project/organisation scope, rule/action scope, assigned-profile membership and seat, and subtask-state scope. Keep team existence and organisation validation in the existing issue-team trigger. Revoke direct execution only from the trigger-only workflow functions and executor; their database trigger path remains unchanged.

## Deepened module and seam

The caller-facing contract is the pair of an action type and a config object. Callers should not need to know how the implementation checks nested JSON, validates date and UUID values, or safely converts those values before an action runs.

The TypeScript side should deepen the existing workflow type/utility path rather than add a thin pass-through module:

- `WorkflowRuleAction` and `WorkflowRuleActionInput` correlate each action type with its own config type.
- `workflowUtils.ts` owns the pure runtime parser/validator and the editor-facing error mapping. The parser accepts an unknown/draft config and returns a typed action config only after all checks pass.
- The workflow editor keeps a draft shape that permits incomplete form state. It crosses the parser's interface only when saving; the validated parse result is the payload sent to the RPC, not a second reconstruction from generic fields.
- `fetchProjectWorkflowRules` parses config from the Supabase response before exposing typed rows. A malformed response becomes a query error with a useful, non-sensitive message instead of an unchecked cast.

The database seam is the action row's `action_type` and `config`:

- A shared Postgres validator owns the authoritative config and row-scope rules.
- A table trigger applies it to inserts and changes to the action's scope, type, config, or deletion state. It validates reactivation and permits an unchanged legacy row to be soft-deleted. This covers both the atomic RPCs and direct authenticated table writes.
- A `workflow_rules` scope trigger validates inserts and scope changes against the referenced project's organisation, and rejects changes that would leave active child actions mismatched. A `projects` scope trigger rejects an organisation change that would strand workflow rules. These paths matter because authenticated users can update both tables directly; the current editor does not move rules or projects between organisations.
- `kb.apply_workflow_action` calls the same validator before its existing action branch and confirms that the action row, parent rule, project, and issue share the same organisation/project scope. Revoke direct execute on it and on `kb.run_issue_workflow_rules`; the existing issue-created/state-entered trigger remains their only application caller.

The TypeScript parser and SQL validator necessarily implement the config rules in different languages. Keep their behavior aligned with the same table and mirrored valid/invalid test cases. The database is authoritative; the parser is a caller-side adapter for useful form errors and safe response parsing. Do not add a port or mock adapter for SQL execution when the local Postgres test database already exercises the real seam.

## Accepted action config

All configs must be JSON objects with only the keys listed below. Action type remains outside the config. Empty or incorrectly typed required values fail validation.

| Action type | Accepted config | Rules |
| --- | --- | --- |
| `assign_users` | `{ "profile_ids": ["<uuid>", ...] }` | Non-empty array of canonical hyphenated UUID strings (hex digits, either case). Preserve duplicate IDs; the executor avoids inserting an already-active assignment. |
| `assign_team` | `{ "team_id": "<uuid>" }` | Required UUID string. Config validation checks its shape only. At execution, the existing issue-team trigger requires the team to exist, be active, and belong to the issue's organisation; it does not impose project ownership. |
| `set_due_date` | `{ "mode": "absolute", "date": "YYYY-MM-DD" }` or `{ "mode": "relative", "days": integer }` | Absolute dates must be exact four-digit `YYYY-MM-DD` Gregorian dates in years 0001–9999. Relative days must be JSON numbers representing signed PostgreSQL `integer` values. Negative offsets remain valid. Reject unknown modes, decimals, overflow, and extra keys. The database also rejects an offset if `CURRENT_DATE + days` is outside PostgreSQL's date range. |
| `add_comment` | `{ "text": "..." }` | Required string containing a character other than ASCII whitespace (space, tab, LF, VT, FF, CR). Preserve the raw config. The executor continues to trim ordinary spaces with `btrim` when creating the comment. |
| `create_subtasks` | `{ "items": [{ "title": "...", "state_id"?: "<uuid>" \| null, "priority"?: "none" \| "low" \| "medium" \| "high" \| "urgent" \| null }, ...] }` | Require a non-empty array with at least one title containing a character other than ASCII whitespace. Each item must be an object with only these keys; `title` is required, and optional state/priority values must have the listed types. Preserve empty/ASCII-whitespace-only draft rows if another row has a qualifying title. The executor trims ordinary spaces and skips empty/space-only results; tabs and newlines remain title content, matching current `btrim` behavior. Null or omitted `state_id` inserts the subtask with `state_id = NULL`; it does not select the project default, despite the current editor option label. Null or omitted priority inherits the parent issue's priority. |

All UUIDs must match the same canonical hyphenated format in TypeScript and SQL. Comment text and the minimum nonblank subtask-title check use the same ASCII-whitespace test in both validators. Keep the executor's existing ordinary-space-only `btrim` for subtask creation: a tab/newline-only row is allowed only alongside a qualifying title and remains content rather than being skipped. Reject unknown keys both at the config level and inside each subtask item. The type and shape checks do not resolve `assign_team.team_id`: to avoid duplicating the existing issue-team trigger, a wrong-organisation, deleted, or nonexistent team can still be saved and will make an issue-triggered execution fail and roll back. The editor should let the user replace that reference.

The executor currently normalizes an invalid subtask priority to `none`. Rejecting such values at persistence is intentional; the current UI has no priority editor. Missing/null priority remains valid and inherits the parent issue priority. No action effect changes for a config satisfying this table. Action summaries keep their current count semantics: they count configured profile IDs/subtask rows, including duplicates and blank-title rows, rather than predicting how many effects will occur.

### Row and reference scope

Config shape alone is not enough for this seam. The action row carries `organisation_id` and `project_id` separately from `rule_id`, while the foreign key checks only that the rule ID exists. The action table's RLS policies check the row's own scope; they do not prove that the parent rule has that same scope. The issue trigger loads actions by `rule_id`, and `kb.apply_workflow_action` runs as `SECURITY DEFINER`. The existing persistence pgTAP fixture deliberately creates a mis-scoped child action, which confirms this state is representable.

The database validator must enforce these invariants:

- The action's project exists and its organisation matches the action. The referenced workflow rule exists and its organisation/project match the action. Reject any mismatch.
- Every `assign_users.profile_ids` entry belongs to a member with an `open-kb` app seat in the action's organisation. The issue-assignee profile foreign key alone does not establish this membership.
- Every non-null `create_subtasks.items[].state_id` resolves to a non-deleted state in the action's organisation and either the action's project or an organisation-wide state (`project_id IS NULL`).
- Keep team existence/active/organisation validation in `kb.validate_issue_team_org` when `assign_team` updates the issue. Do not add a project-specific team policy or duplicate that check here.

Run contextual checks on action inserts and relevant updates, during migration preflight, and immediately before execution. Check action row and parent rule scope against the issue before the action branch. If a profile loses its seat or a referenced state is soft-deleted or removed after save, reject execution with a rule/action-scoped error and let the issue transaction roll back. The user can replace or remove the stale reference before automation resumes. A team that becomes invalid is rejected by the existing issue-team trigger at execution and also rolls back the issue write.

The validator needs read access to rule, project, state, membership, and seat data hidden from some callers. Keep it read-only, `SECURITY DEFINER`, schema-qualified, and on a fixed `search_path`. The action, rule-scope, and project-scope trigger helpers must also use fixed paths and be `SECURITY DEFINER` so authenticated/service-role DML can invoke the revoked validator only through database triggers. Revoke direct execute on the validator, all three trigger helpers, `kb.apply_workflow_action`, and `kb.run_issue_workflow_rules` from `PUBLIC`, `anon`, `authenticated`, and `service_role`. Do not expose these functions as PostgREST RPCs.

## Implementation sequence

### 1. Make the TypeScript action model represent stored data

Update `src/apps/kb/src/types/index.ts`:

- Replace the unused/mismatched `WorkflowActionConfig` union with config payload types keyed by `WorkflowActionType`.
- Make `WorkflowRuleAction` a discriminated union of row fields, `action_type`, and the matching config payload.
- Make `WorkflowRuleActionInput` preserve that correlation while retaining optional `sort_order`.
- Keep draft editor data separate from persisted/input types. Do not weaken the persisted type back to `Record<string, unknown>` to make form editing convenient.

Update `src/apps/kb/src/lib/workflowUtils.ts`:

- Add a pure parser with an explicit `(action_type: unknown, config: unknown)` input. It validates the five action types and their config shapes, then returns the correlated typed payload or a field-specific error.
- Cover JSON object/type checks, required and unknown keys (including nested item keys), canonical UUID format, exact Gregorian calendar dates, JSON-number integer bounds, ASCII-whitespace-only strings, subtask item shape, optional state/priority values, and unsupported action types.
- Keep rule-level validation, but have it rely on the action parser rather than duplicating partial checks. The save handler must consume one validated parse result so it does not validate and then rebuild a separate payload.
- Make `summarizeWorkflowAction` exhaustive over the discriminated union. Adding an action type should require handling it in the parser, summary, editor, database validator, and tests.

Update `src/apps/kb/src/components/projects/ProjectWorkflowPanel.tsx`:

- Define an editor-only draft shape that can contain empty strings, missing selections, and blank subtask rows.
- Retain the existing editor controls and error toasts. Parse the whole draft before calling create/update; do not send partially checked generic config.
- Remove config casts made unnecessary by the per-action draft cases. Keep sort-order assignment, rule name trimming behavior, and trigger/status semantics unchanged.

Update `src/apps/kb/src/api/workflows.ts`:

- Parse action rows returned by Supabase instead of asserting `data` to `WorkflowRuleAction[]`. Check the action type/config pair and preserve the remaining row fields.
- Keep the existing atomic create/update/delete RPC calls and query ordering/grouping unchanged.
- Throw a descriptive query error for malformed action data. Do not return a partially trusted rule list.
- Add `src/apps/kb/src/api/__tests__/workflows.test.ts` (following the nearby API test conventions) to show a malformed action response rejects the whole project-rule query rather than returning a partial list.

### 2. Add the authoritative Postgres validator

Add a new timestamped migration after `20260630090000_open_kb_atomic_workflow_rule_writes.sql`. Do not edit already-applied migrations.

The migration should:

1. Create one internal `kb.validate_workflow_action_config` function that accepts a `kb.workflow_rule_actions` row, returns normally for valid data, and raises SQLSTATE `22023` for semantic config or scope violations. Validate the action type, config shape, action/project/rule scope, assigned-profile membership, and subtask-state scope. Keep it read-only, schema-qualified, free of dynamic SQL, and on a fixed `search_path`. Error messages should name the action/field but must not echo user config values. Map UUID/date/integer cast failures and relative-date overflow to `22023`.
2. Implement the accepted rules from the table above, including nested subtask key/type checks. Require strings for UUID/date/text fields and JSON numbers for `days`; do not rely on `->>` alone, which erases JSON type distinctions. Check exact calendar dates before casting. Check `CURRENT_DATE + days` safely and raise `22023` if PostgreSQL date arithmetic would overflow.
3. Before the legacy audit, lock `kb.projects`, `kb.workflow_rules`, and `kb.workflow_rule_actions` against concurrent writes and hold the locks through trigger installation. Audit every active rule for project/organisation scope and every active action row with the validator. Abort on the first invalid config, action/project/rule mismatch, missing member/Open-KB seat, or missing/deleted/out-of-scope subtask state. Include rule/action IDs and action type in action diagnostics. Do not rewrite legacy configs. Deleted rows do not block rollout, but any reactivation must validate.
4. Add a `SECURITY DEFINER` action-trigger wrapper with a fixed path and a `BEFORE INSERT OR UPDATE OF organisation_id, project_id, rule_id, action_type, config, deleted_at` trigger. Validate every insert and any relevant scope/type/config change, and validate deleted-to-active transitions. Permit a soft-delete-only update when the legacy config and scope are unchanged; do not skip validation if the same update also changes scope, type, or config.
5. Add a fixed-path `SECURITY DEFINER` trigger on `kb.workflow_rules` for insert and updates to `organisation_id`, `project_id`, or `deleted_at`. Reject a scope that does not match the referenced project, and reject a change that would leave any active child action outside the new rule scope, using SQLSTATE `22023`. Permit soft-deleting a legacy rule when its scope is unchanged; validate scope on reactivation. This closes direct rule insert/update paths; the editor does not currently move rules between projects.
6. Add a fixed-path `SECURITY DEFINER` trigger on `kb.projects` for `organisation_id` changes. Reject a move that would leave any workflow rule, including a soft-deleted rule, scoped to a different organisation, using SQLSTATE `22023`. This closes the reverse project-to-rule update path; existing project team validation does not enforce workflow scope.
7. Serialize scope checks with related writes. The action validator must read the project and parent rule `FOR SHARE`; the rule-scope trigger must read its project `FOR SHARE`. The project-update trigger already holds the project row lock and should inspect workflow rules without taking child-row locks. This lets inserts and scope changes on one project wait on the same project row while avoiding a reverse lock dependency. Add a two-session regression check that races an action insert, a rule move, and a project organisation change; no mismatched scope may commit. A deadlock may abort one writer, but it must not leave mismatched rows.
8. Revoke direct execution of the validator and all three trigger helpers from `PUBLIC`, `anon`, `authenticated`, and `service_role`. Also revoke those roles from `kb.apply_workflow_action(kb.issues, kb.workflow_rule_actions)` and `kb.run_issue_workflow_rules()`. They are internal, trigger-only functions, not PostgREST RPCs. The trigger path continues to run as the function owner. Verify authenticated and service-role writes still invoke validation, invalid rows fail, and direct execute is denied: inspect each function ACL for no `PUBLIC` grant and assert `has_function_privilege` is false for `anon`, `authenticated`, and `service_role`. This also satisfies `open_kb_schema_invariants_test.sql`, which currently detects the executor and trigger function as exposed `SECURITY DEFINER` functions.
9. Replace `kb.apply_workflow_action` in this new migration with its current implementation plus a call to the shared validator before the `CASE` and a check that the action row and parent rule match the issue's organisation/project. Keep every existing action effect, ordering rule, definer execution, recursion guard, and exception propagation unchanged. Carry forward the function body because applied migrations are immutable.
10. Leave the action table's storage type/check, workflow RPC transaction semantics, RLS policies, rule-selection behavior, and activity records unchanged. The narrow internal-function revokes above are intentional; authenticated table and RPC permissions remain as they are.

### 3. Add TypeScript contract tests

Extend `src/apps/kb/src/lib/__tests__/workflowUtils.test.ts`:

- Add valid and invalid examples for all five action types, plus an unsupported `action_type` case.
- Cover non-object configs, wrong JSON types (including a string-valued `days`), missing/extra top-level and nested keys, malformed/empty UUIDs, valid boundary/leap dates (`0001-01-01`, `2000-02-29`, `9999-12-31`), invalid year/leap/calendar dates (`0000-01-01`, `1900-02-29`, `2026-02-30`), wrong date formats, fractional/out-of-range day values, unsupported date modes, ASCII-whitespace-only comments and all-whitespace-only subtask arrays, empty/space-only draft rows alongside a valid title, tabs/newlines preserved as content, empty arrays, malformed subtask items, invalid state IDs, and invalid priorities.
- Confirm both PostgreSQL integer endpoints parse as integers; the database separately rejects either endpoint when adding it to `CURRENT_DATE` would overflow `DATE`.
- Confirm null/omitted subtask state and priority are accepted, duplicate profile IDs remain in the payload, and blank draft rows remain accepted when another title contains non-whitespace ASCII.
- Replace placeholder identifiers such as `user-1` and `state-1` with UUID-shaped values where tests cross the parser.
- Assert accepted configs preserve the current payload shape and do not add `action_type` inside config.
- Keep summary tests for all five action types and assert counts retain current semantics for duplicate profile IDs and blank-title subtask rows. Use an exhaustive switch so a new action cannot silently get a generic label.

### 4. Add Postgres contract and execution tests

Add `supabase/tests/open_kb_workflow_action_config_test.sql` using the repository's pgTAP conventions. Keep `open_kb_workflow_rule_persistence_test.sql` focused on persistence atomicity unless a small shared assertion clearly improves locality.

Test through authenticated calls and real rows:

- Each of the five accepted config shapes is insertable through `kb.create_workflow_rule` and direct `kb.workflow_rule_actions` DML under RLS.
- Representative invalid configs fail through both `kb.create_workflow_rule` and direct action-row DML with SQLSTATE `22023`. Run the detailed wrong-type, unknown-key, UUID/date, integer/date-overflow, empty-value, subtask, and priority cases through the validator/table trigger. A malformed create and update RPC each prove full transaction rollback; do not duplicate every edge case through both write paths.
- Direct action-row writes fail when rule/action scope or project/organisation scope mismatches, an assigned profile lacks an Open-KB seat, or a subtask state is missing, soft-deleted, or belongs to another project/organisation. Updates to `rule_id`, `organisation_id`, or `project_id` must be checked too. A mismatched parent-rule insert, a scope change that strands active children, or reactivation of a rule with an invalid scope must fail and roll back. An authenticated project organisation change that would strand a workflow rule must also fail and roll back.
- Use two database sessions to race (1) an action insert against a rule scope update and (2) a rule/action insert against a project organisation change. A competing write may block or abort, but no committed action/rule/project combination may violate the scope checks.
- If a referenced member loses the seat or a subtask state is soft-deleted after persistence, the issue-trigger test confirms execution fails before effects and the issue transaction rolls back.
- Invalid config in create/update causes the complete RPC transaction to roll back. For update, assert the parent patch and soft-deletion of prior actions also roll back. Update the existing persistence test's expected SQLSTATE: the new validator raises `22023` before the old action-type `CHECK` constraint can fire.
- Verify anonymous/authenticated/service-role callers cannot execute the validator, three trigger helpers, or executor directly; check ACLs for no `PUBLIC` execute grant and use `has_function_privilege` for the three API roles. Authenticated and service-role writes must still pass through validation triggers. The existing `open_kb_schema_invariants_test.sql` must pass with the new internal-function ACLs.
- Exercise all five effects together through one issue-created rule. Verify issue-created state filtering with matching and nonmatching states. Exercise the state-entered selection path separately with a representative action, and confirm it fires on entry but not when `state_id` is unchanged. Use non-commuting effects and distinct sort orders to verify both rule and action order; existing tie-breaks remain `sort_order, created_at`.
- Assert one existing `workflow.executed` activity per matching rule, with its current payload; do not add per-action activity rows.
- Confirm a malformed synthetic action passed directly to the executor is rejected before side effects. Call as the database test owner after `RESET ROLE`; do not disable triggers or add a production bypass.
- Confirm subtasks keep null `state_id` as NULL, inherit parent priority when priority is omitted/null, trim ordinary spaces and skip empty/space-only titles, preserve tab/newline title content in an otherwise valid action, and respect the workflow recursion guard.
- A wrong-organisation, deleted, or nonexistent team remains writable as a UUID-shaped config because team scope is deliberately checked by the existing issue-team trigger at execution. Assert that the trigger then rejects the issue write and the transaction rolls back; do not expect the action-row validator or migration preflight to check teams.

The current `open_kb_workflow_rule_persistence_test.sql` seeds `c_action_misscoped` with project A under a rule in project B. Move that row to a separate expected-failure insert and assert SQLSTATE `22023`; remove assertions that expect the invalid action to exist. Keep the wrong-scope update/delete no-op checks against `c_rule_misscoped`. Seed a valid child under that project-B rule if the test needs to prove a wrong-project request cannot change an active child. The create/update rollback cases currently catch `check_violation`; change only those handlers for bad action types to catch SQLSTATE `22023`, since the validator runs before the existing action-type `CHECK`. Leave unrelated check-constraint handlers unchanged.

Use `CURRENT_DATE`-relative assertions for relative due dates. Do not make tests depend on a wall-clock date.

### 5. Verify the editor at its existing interaction seam

Update `src/tests/tests/apps/kb/interactions.spec.ts` and `src/tests/tests/fixtures/openKb.ts` only where the current mock needs new accepted payloads:

- Assert the editor prevents an invalid action from issuing a write RPC and shows the parser's field-specific toast.
- Submit valid examples for all five action types and assert the single create/update RPC contains the exact accepted config shape, with `action_type` beside `config`, not nested inside it. Do not add a priority control.
- Preserve current create/edit/toggle/delete expectations and fixture mutation behavior. The route mock already accepts generic action payloads; change it only if a new case needs it. The mock proves browser mapping, not database validation.
- Scope assertions to the rule being edited so seeded workflow rules cannot satisfy an unrelated card assertion.

### 6. Run checks in increasing scope

1. `pnpm --dir src/apps/kb test` for the parser, API read parser, and existing Open-KB unit tests.
2. `pnpm --dir src/apps/kb typecheck` to catch downstream uses of the stricter discriminated union. The current baseline has three known diagnostics: `ProjectWorkflowPanel.tsx` reports the unsupported `Dialog.onOpenChange` prop and its implicit-any callback, and `ProjectDetailPage.tsx` reports unused `labels`. Add no diagnostics; do not fold those unrelated fixes into this work.
3. `pnpm --dir src/apps/kb lint` runs ESLint across the whole KB package, not only changed files. The current baseline has one known error for the same unused `labels` in `ProjectDetailPage.tsx`; add no new lint findings and do not fix that unrelated warning here.
4. Confirm the Supabase CLI is targeting the local disposable stack before running `pnpm --dir src db:reset`. Never use `--linked` or reset a shared/remote database. The reset applies the new migration and its legacy-row preflight from a clean local database.
5. `pnpm --dir src db:test` for every pgTAP test, including the new action-contract tests, the updated workflow persistence test, and schema invariants.
6. `pnpm --dir src test:e2e -- tests/tests/apps/kb/interactions.spec.ts` with the local app/database to verify the editor flow.

Fix every new failure before broadening the check. The known baseline typecheck/lint diagnostics may remain unchanged. Do not treat unit tests as proof that issue-trigger execution works; the pgTAP assertions are required.

## Acceptance criteria

- The action type and its config stay correlated in TypeScript; no workflow read/write path falls back to an unchecked `Record<string, unknown>` cast.
- A malformed config cannot be saved through either atomic RPC or authenticated direct action-row writes.
- The migration preflight checks every active legacy rule and action for the listed shape and scope invariants. It aborts without rewriting data if any row fails; rule failures identify the rule, and action failures identify the rule, action, and action type. Do not claim deployed data passes until that migration has run against it.
- All five action effects run through issue-created automation with current effects, ordering, recursion guard, and per-rule activity records. State-entered selection is separately verified, including the unchanged-state no-op.
- Malformed configs produce SQLSTATE `22023` before a later UUID/date cast failure. Runtime validation remains as defense in depth, including safe relative-date arithmetic.
- Existing workflow RPCs, authenticated table permissions, and table RLS remain unchanged. Direct execution of trigger-only `SECURITY DEFINER` workflow functions is revoked.
- Vitest, pgTAP, and the focused Playwright test pass. Typecheck/lint introduce no findings beyond their recorded baseline diagnostics.
- No new runtime dependency, storage-format change, mock execution adapter, or unrelated security policy change is introduced.

## Risks and safeguards

- **Legacy invalid config can block migration.** The migration's read-only preflight is the data gate. It reports the first failing rule/action IDs and action type, then rolls back without rewriting rows. The repository has no deployment data from which to claim the preflight will pass. Repair reported rows in a separately reviewed data change, then retry; never coerce or silently disable them.
- **TypeScript and SQL can drift.** Keep one explicit contract table and parallel valid/invalid cases in Vitest and pgTAP. The database remains the authority at writes and execution.
- **Direct table writes are part of the contract.** RLS alone permits malformed or mis-scoped child rows. The action-row trigger must validate config and parent-rule scope for direct DML as well as RPC writes.
- **The executor runs with elevated privileges.** Keep the internal validator and trigger helpers read-only where applicable, fixed-path, and revoked from API roles. Revoke direct execution of the executor and trigger functions too. Test authenticated/service-role trigger writes and direct-call denial; exercise the executor-only malformed-input guard as the database test owner.
- **Concurrent scope changes can contend.** Scope checks must lock the project and rule rows they inspect. A deadlock may abort one competing transaction, but it must never allow mismatched scope to commit.
- **A saved target can lose its scope.** The runtime guard rejects members without an Open-KB seat and missing/deleted/out-of-project states, then rolls back the triggering issue write. The existing issue-team trigger rejects a deleted, missing, or cross-organisation team at execution. The editor must replace or remove stale references before automation resumes.
- **Bad or stale scoped config can affect issue writes.** Fail before persistence and keep the runtime guard. A membership/state scope change after persistence stops the workflow action and rolls back the triggering issue write until an editor repairs the rule. Preserve the current rethrow/rollback semantics instead of swallowing failures or partially applying a rule.
- **Action semantics can drift during validation.** Preserve negative relative offsets when date arithmetic is representable, comment trimming, ordinary-space title trimming, null state as SQL NULL, null/omitted priority inheritance, empty/space-only title skipping, action ordering, per-rule activity rows, and trigger recursion behavior. Rejecting malformed priorities, unknown keys, invalid shapes/references, and unsafe date arithmetic is intentional; do not normalize them into different actions.
- **`kb.apply_workflow_action` lives in an applied migration.** Add its replacement body in the new migration; never revise the historical migration in place.

## Completion checklist

- [x] Contract table and TypeScript discriminated types agree.
- [x] Editor draft parsing and Supabase response parsing use the TypeScript action parser.
- [x] Migration preflight, config/context validator, action/rule/project scope triggers, runtime guard, and internal-function ACLs are present.
- [x] pgTAP covers all action types, bad inputs, scope mutations, atomic rollback, and both issue trigger events; a two-session check covers concurrent scope changes.
- [x] Playwright covers client-side rejection and valid payload shapes.
- [x] Required local checks pass apart from the recorded baseline typecheck/lint diagnostics; the final diff is limited to this implementation and plan.
