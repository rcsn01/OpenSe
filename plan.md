# Implementation plan: atomic Open-KB workflow rule persistence

## Goal

Make each workflow-rule mutation made through the Open-KB persistence API, including its related action writes, one database transaction. Today the workflow editor can successfully write the rule row and fail while replacing its actions, or successfully soft-delete actions and then fail while updating the rule. Move those multi-row write sequences behind one Postgres call per create, update, or delete operation. This does not make direct table writes from other authenticated clients atomic.

The application RPC adapter, database migration, pgTAP coverage, and Playwright fixture/interactions are implemented in this branch. The new persistence and workflow interaction tests pass. The full database suite still fails on the pre-existing anonymous execute grants for `kb.apply_workflow_action` and `kb.run_issue_workflow_rules`; those grants are outside this plan's scope.

## Decisions resolved with the recommended answers

1. **Make all three application lifecycle writes atomic.** Create inserts a rule and its actions together. Update applies the rule patch and, only when supplied, replaces its actions together. Delete soft-deletes the rule and its active actions together. Making only create atomic would leave the same partial-write class in update and delete.
2. **Put the seam in the existing `kb` schema.** Add one narrowly scoped Postgres RPC function for each existing create, update, and delete operation. Keep `createWorkflowRule`, `updateWorkflowRule`, and `deleteWorkflowRule` as the TypeScript entry points. Each entry point makes one RPC write call instead of a series of table requests.
3. **Run as the authenticated caller.** Declare the functions `SECURITY INVOKER`, retain current table grants and RLS policies, and grant function execution only to `authenticated`. Do not introduce a new `SECURITY DEFINER` facade or weaken RLS.
4. **Preserve update presence semantics.** An omitted `actions` field leaves the actions alone; an empty array replaces them with no active actions. Omitted `state_id` leaves the rule unchanged; explicit `null` clears it. Preserve current action ordering, sort-order defaults, soft deletion, and name normalization.
5. **Remove unused post-write reads.** No call site reads the `WorkflowRule` value currently returned by create/update. Return `void` from those TypeScript mutation functions and rely on the existing query invalidation to refresh the project list. This also avoids reporting a successful database write as failed because a redundant read immediately afterward failed.
6. **Test transaction behavior against Postgres.** Use pgTAP to prove rollback after a child-action constraint failure, and use the existing Playwright fixture to verify that the editor makes one RPC write per mutation. The browser fixture checks request mapping; it is not the proof of database atomicity.

Rejected alternatives:

- Keep multiple PostgREST table writes and compensate on failure. Compensation can fail too, and it cannot make earlier commits atomic.
- Add a `SECURITY DEFINER` facade. Existing RLS already expresses project-edit access, and elevated functions would bypass the intended caller privileges. The standalone generic security-definer scan omits the `kb` schema, so the new pgTAP test must check these functions explicitly. `open_kb_schema_invariants_test.sql` does inspect `kb`, but currently fails on the pre-existing `anon` execute grants for `kb.apply_workflow_action` and `kb.run_issue_workflow_rules`; those grants are outside this plan's scope.
- Add a separate production in-memory persistence adapter solely for tests. The transaction belongs in Postgres. Extend the existing Playwright route mock only to model the RPC request and refreshed rows.

## Evidence and current behavior

- `src/apps/kb/src/api/workflows.ts:94-128` soft-deletes active action rows and then inserts their replacements using separate Supabase requests.
- `src/apps/kb/src/api/workflows.ts:130-157` inserts a rule, calls the action replacement path, then reads the project rules again.
- `src/apps/kb/src/api/workflows.ts:159-194` updates the rule, optionally replaces its actions, then reads the project rules again.
- `src/apps/kb/src/api/workflows.ts:196-224` soft-deletes actions before soft-deleting the rule, also in separate requests.
- `src/apps/kb/src/hooks/queries/useWorkflows.ts:26-57` invalidates the project workflow query after successful mutations.
- `src/apps/kb/src/components/projects/ProjectWorkflowPanel.tsx:354-403` awaits create/update/delete only for success or error handling. It does not read the returned rule.
- `supabase/migrations/20260620090030_open_kb_functions_triggers.sql:868-884, 920-936` shows both issue-created and state-entered paths loading active actions by `rule_id`. A partly saved active rule can therefore affect later issue processing.
- The `workflow_rules` and `workflow_rule_actions` RLS policies in `supabase/migrations/20260620090050_open_kb_workflow_rls.sql` require project access and `projects.edit` for writes.
- `workflow_rule_actions.config` has no shape constraint, and `kb.apply_workflow_action` is `SECURITY DEFINER` and consumes values from it. Its profile/state casts are in `supabase/migrations/20260620090030_open_kb_functions_triggers.sql:700-841`. The generic `issue_assignees` table definition and profile FK are in `supabase/migrations/20260620090020_open_kb_extended_tables_indexes.sql:5-96`; the issue state FK is in `supabase/migrations/20260620090010_open_kb_core_tables.sql:141-165`. The workflow action rule FK is at `supabase/migrations/20260620090020_open_kb_extended_tables_indexes.sql:518-535`.
- `src/apps/kb/src/supabaseClient.ts` scopes the client to `kb`; `supabase/config.toml` already exposes the `kb` schema to PostgREST.
- `src/package.json` provides `db:test`, and `supabase/tests/open_kb_private_project_reads_test.sql` demonstrates role-scoped pgTAP setup.
- The existing browser test at `src/tests/tests/apps/kb/interactions.spec.ts:80-98` waits for a direct `workflow_rules` POST. It must follow the new RPC request instead.

## Target design

The module remains the workflow persistence adapter between the editor and Supabase. Its existing operation inputs stay in place; the implementation delegates each write to one RPC function in `kb`. The function owns ordering, row scoping, action replacement, and rollback. Reads remain separate and continue through `fetchProjectWorkflowRules`.

Add a timestamped migration after the current latest migration, `20260629092000_org_isolation_hardening.sql`. Create exactly `kb.create_workflow_rule(p_input jsonb)`, `kb.update_workflow_rule(p_input jsonb)`, and `kb.delete_workflow_rule(p_input jsonb)`. Each function returns `void`. TypeScript calls each with `db.rpc(name, { p_input: payload })`. `p_input` must be a JSON object. Create receives the existing `WorkflowRuleInput` fields; update receives the existing `WorkflowRuleUpdateInput` fields; delete maps its existing camel-case input to `organisation_id`, `project_id`, and `rule_id`. This JSON object preserves key presence, so update must distinguish an omitted `state_id` from explicit JSON `null`, and an omitted `actions` key from an empty array. Reject a present `actions` value that is not an array before changing rows.

All functions must:

- Be `SECURITY INVOKER`, use schema-qualified table/function references, and avoid dynamic SQL. Existing RLS helper functions remain unchanged; this migration must not add a definer wrapper.
- Let errors propagate. Do not catch an exception and return success, because PostgREST must see the error to roll back the function call's transaction. In particular, let the existing `action_type` check constraint fail during child insertion rather than pre-validating it before the parent write; the rollback test must cover a failure after an earlier statement.
- Use the current table RLS policies and identifier scope. Do not trust an action payload to supply its own organisation, project, or rule ID.
- Explicitly revoke execute from `PUBLIC` and `anon` on all three `(jsonb)` signatures, then grant execute to `authenticated`. Do not change table privileges or RLS policies in this work.
- Keep the database schema unchanged apart from these functions and their grants. Do not alter `kb.apply_workflow_action`, workflow triggers, action constraints, or stored JSON shapes.

### Create

1. Require `p_input.actions` to be a JSON array before the parent insert. This checks the required input envelope only; do not pre-validate action types or config contents. Insert the rule with the current behavior: trim the name in the TypeScript adapter; preserve the current defaults for state, enabled, and rule sort order; let database defaults populate actor and timestamps.
2. Insert all action rows using the newly created rule ID and the same organisation/project values as that rule. Keep `action_type` in its column and write `config` unchanged as JSONB. Preserve explicit sort order, and default missing or nullish order to `(zero-based array index + 1) * 10`, matching the current TypeScript mapping.
3. If any child insert fails, allow the exception to escape. The rule insert and every earlier child insert in this RPC request must roll back.

### Update

Before the first write, require an update object and, if its `actions` key is present, require that value to be a JSON array. This validates the request envelope only, not action types or config contents.

1. Match and update the parent rule by `id`, `organisation_id`, and `project_id` under the existing update policy. Do this before touching actions. The update itself acquires the parent row lock and serializes concurrent calls through this write path without requiring an elevated function or a separate read. Do not add a `deleted_at IS NULL` filter; the current adapter can update a soft-deleted row by ID.
2. Preserve patch semantics. Omitted scalar keys stay unchanged. Explicit JSON `state_id: null` clears the value. Preserve the existing conversion of an empty state ID to null in the TypeScript adapter. Trim `name` when supplied, as the current adapter does.
3. If no accessible parent row was updated, raise `Workflow rule not found after update` before changing action rows. Do not disclose whether an inaccessible rule exists elsewhere.
4. Detect whether the actions key was supplied. If it was omitted, leave action rows untouched. If it is present, soft-delete the active action rows for the matched organisation/project/rule and insert the replacement array. An empty array means soft-delete all current active actions and insert none.
5. Use the same organisation/project/rule values used to match the parent for all child updates and inserts. A malformed or disallowed action insert must abort the RPC so the scalar patch and prior soft deletes roll back together.
6. An action-only patch is permitted when it includes an actions array. Update the matched parent row without changing its domain fields so the row lock still serializes concurrent action replacements and the existing `updated_at` trigger records the change. If an update contains none of the recognized scalar keys (`name`, `trigger_event`, `state_id`, `enabled`, `sort_order`) and no `actions` array, reject it before making a write. Reject unknown update keys rather than silently ignoring fields the current adapter would send to PostgREST.

### Delete

1. Capture `v_deleted_at := transaction_timestamp()` before any write. Update the matching parent row's `deleted_at` first, using `id`, `organisation_id`, and `project_id`, without filtering on its existing `deleted_at`. Capture the affected-row count without returning parent data. The current adapter can update an already soft-deleted parent again.
2. If no parent row matches, return successfully without touching action rows. Preserve the successful no-op result for a missing or inaccessible ID. Unlike the current child-first sequence, checking the parent first also prevents a visible but mis-scoped child row from being changed when the parent does not match.
3. Use the captured `v_deleted_at` to soft-delete all currently active action rows for the same organisation/project/rule in the same RPC.
4. If the action update fails, let it abort the request. The parent soft delete must roll back as well.

### TypeScript persistence adapter

Update `src/apps/kb/src/api/workflows.ts`:

- Replace the create/update/delete sequences of `.from(...).insert/update(...)` calls with one `db.rpc(...)` call apiece.
- Keep the existing exported operation names and input types. Make create/update return `Promise<void>` because no call site consumes their reconstructed rule value.
- Remove `replaceWorkflowRuleActions`; its multi-request implementation is the source of the split transaction.
- Remove the post-write `fetchProjectWorkflowRules` calls from create/update. Keep `fetchProjectWorkflowRules`, `normalizeWorkflowRule`, the two read queries, filters, ordering, and action grouping unchanged.
- Preserve existing input normalization and error behavior. For create, trim `name`, map missing or null `state_id` to null, default `enabled` to true and `sort_order` to 0, and pass `actions` unchanged. For update, trim a supplied `name`, omit an undefined `state_id`, and map explicit null or an empty state ID to null; omit `actions` when undefined and pass an empty array when supplied. Map delete's `{ organisationId, projectId, ruleId }` input to the JSON keys `organisation_id`, `project_id`, and `rule_id`. If the RPC returns an error, throw it so the current panel catches it and shows its existing toast.
- Do not change `useProjectWorkflowRules` or query invalidation behavior. On success, the existing hooks invalidate and refresh the project rule list.

The return-value change is justified by the call-site search: `ProjectWorkflowPanel` awaits the result but never reads it, and the hooks ignore the mutation result. The project query is the source of displayed rule data.

### Browser fixture and interaction coverage

Update `src/tests/tests/fixtures/openKb.ts` to recognize the `POST /rest/v1/rpc/...` requests. Read each operation's payload from `p_input` and apply it to the fixture's in-memory rows using the same observable behavior: create inserts parent and actions; update respects absent versus empty actions; delete soft-deletes parent and active actions. Capture one `deletedAt` value per mocked delete RPC and apply it to the parent and active action rows. Return JSON `null` for each successful void function. Seed a known active rule and action for the edit, toggle, and delete tests; keep assertions scoped to that seed and the rule created by the create test.

Update `src/tests/tests/apps/kb/interactions.spec.ts`:

- Change the existing create test to wait for `POST /rest/v1/rpc/create_workflow_rule` rather than a `workflow_rules` table POST. Submit a name with surrounding spaces. Verify `p_input.name` is trimmed, the default `enabled` and rule `sort_order` are true and 0, and the action array preserves its `action_type`, config, and order. Confirm the editor shows the trimmed rule after query refresh. Scope the action-summary assertion to the rule card named `Review comment rule` so the seeded rule cannot satisfy it.
- Add an edit test that changes rule fields and replaces actions with one update RPC. Submit a padded name and assert the RPC payload trims it and preserves the replacement action's `action_type`, config, and sort order. Edit a seeded `issue_created` rule that has a non-null optional state, clear its status selection, and assert `p_input.state_id` is present with JSON `null`; the panel always includes this key on editor save.
- Add a toggle test that updates `enabled` with one update RPC. Assert `p_input` omits both `state_id` and `actions`, and that the seeded action summary remains after query refresh.
- Add a delete test that makes one delete RPC, asserts `p_input` contains the seeded rule's organisation, project, and ID under the mapped JSON keys, then displays the refreshed list without the rule.
- Assert that each user mutation produces one workflow write RPC. Ignore the GET requests caused by normal query invalidation; do not mistake a refresh read for a second write.

The browser test validates the TypeScript mapping and user flow only. pgTAP remains the authoritative test for transaction rollback.

## Implementation sequence

### Phase 1: Lock lifecycle semantics in tests

Add `supabase/tests/open_kb_workflow_rule_persistence_test.sql` and extend the existing Playwright workflow interaction. Start with cases that state the current contract clearly:

- Create a rule with multiple ordered actions, including a missing/nullish `sort_order` and an explicit order. Check the rule and action columns, parent keys, JSON payloads, defaults, and sort order.
- Cause an action insert to fail after the rule insert by placing a valid action before an `action_type` rejected by the existing database check. Assert that neither the rule nor any actions from that RPC remain.
- Update a seeded rule and replace its actions. Put a valid replacement before one with a disallowed `action_type`, so failure occurs after the parent update and old actions are soft-deleted. Assert that the parent fields are unchanged, the old actions remain active, and no replacement rows remain.
- Update only `enabled` with `actions` and `state_id` omitted; assert `name`, `trigger_event`, `state_id`, and `sort_order` are unchanged, along with existing active and already-deleted action IDs and `deleted_at` values. Set `state_id` to explicit JSON `null` on an `issue_created` rule and assert it clears. On a `state_entered` rule, clear `state_id` without changing `trigger_event`; assert the existing check constraint rejects the update and leaves the rule unchanged.
- Perform an action-only update with an `actions` array and no scalar keys. Assert rule fields stay unchanged, active actions are replaced with the supplied config and explicit sort order unchanged, and the parent `updated_at` trigger fires.
- Update with `actions: []`; assert all prior active actions are soft-deleted, previously deleted actions keep their timestamps, and no new action is created. Supply a non-array `actions` value and assert it fails before any write, leaving the parent and old actions unchanged.
- Update a missing or inaccessible rule with an actions array; assert the not-found error occurs before any child changes. Also seed a parent in project B with a mis-scoped child row in the caller's accessible project A. Call update with the parent ID but project A's identifiers and verify the child remains active. Reject an update with no recognized patch key and no `actions` array, or with an unknown update key, before writing.
- Reject create with a missing or non-array `actions` value before inserting a parent. Delete a rule with multiple active actions and one previously deleted action; assert the parent and active children are soft-deleted with the same timestamp and the already-deleted child is unchanged.
- Delete a nonexistent ID and the project-B parent from the previous case using project A's identifiers; assert success and verify the mis-scoped child remains active.
- Invoke create/update/delete as an authenticated project editor. As an authenticated project member without `projects.edit`, assert create and update fail without changing rows and delete remains a no-op. Also attempt create with an organisation the caller can edit and a project in another organisation where they have no project access; assert the insert is rejected by RLS. Verify anonymous callers lack execute permission, authenticated callers have it, and all three new functions have `prosecdef = false`. The standalone `supabase/tests/no_public_security_definer_rpcs.sql` scan does not inspect `kb` and is not included by the `db:test` filename glob. `open_kb_schema_invariants_test.sql` does inspect `kb`, but currently fails on the pre-existing `anon` execute grants for `kb.apply_workflow_action` and `kb.run_issue_workflow_rules`; verify the three new functions explicitly here without expanding this work to existing workflow-function grants.

Use realistic auth/profile/organisation/project fixtures, set the JWT subject, and execute calls as `authenticated`, following the local patterns in `open_kb_private_project_reads_test.sql`. Roll back all fixture data at the end. Do not use service-role-only assertions as proof of RLS behavior.

### Phase 2: Add the atomic database implementation

Create the timestamped migration after the current migration head. Implement the three `(p_input jsonb) RETURNS void` functions and their explicit grants. Keep each operation's SQL small enough to review as one transaction. Qualify references, preserve table defaults and triggers, and do not add exception handlers that swallow constraint, foreign-key, or RLS failures.

Apply the migration to a disposable local Supabase database and run the new pgTAP test first. Confirm that the invalid action constraint failure leaves create and update state exactly as before the call. Confirm that update with omitted actions does not rewrite actions.

### Phase 3: Move the TypeScript writes to RPC

Change only `src/apps/kb/src/api/workflows.ts` for the production write path. Keep the read query and exported inputs. Use one `db.rpc` request per write operation, propagate errors, remove the action replacement helper and redundant post-write reads, and set create/update return types to `Promise<void>`.

After the type change, run a repository search for `createWorkflowRule`, `updateWorkflowRule`, `useCreateWorkflowRule`, and `useUpdateWorkflowRule`. Confirm that no caller reads their old returned rule value. Do not add compatibility return wrappers without a newly discovered caller.

### Phase 4: Update the Playwright fixture and interactions

Teach the `openKb` route fixture to handle the three RPC endpoints and apply the write semantics to its mock store. Update the existing create test and add edit, toggle, and delete coverage. Include `workflow` in every added test title because the verification command filters on that word. Check the request body and the number of mutation requests, then check the refreshed list rendered by the editor.

### Phase 5: Run verification and review scope

Run checks in this order, applying and testing the local migration before database-dependent verification:

```sh
pnpm --dir src db:migrate
pnpm --dir src db:test
pnpm --dir src/apps/kb typecheck
pnpm --dir src/apps/kb test
pnpm --dir src exec eslint apps/kb/src/api/workflows.ts tests/tests/fixtures/openKb.ts tests/tests/apps/kb/interactions.spec.ts
pnpm --dir src test:e2e -- tests/tests/apps/kb/interactions.spec.ts --grep workflow
```

`db:migrate` and `db:test` must target the local Supabase project. If the local database needs a reset to apply migrations, first confirm it is disposable and contains no user data; do not reset a shared or remote database as part of this work. Do not deploy or publish the migration.

The current baseline typecheck already reports three unrelated diagnostics in `ProjectWorkflowPanel.tsx:502` (`Dialog.onOpenChange` is not a `DialogProps` member, and the `open` callback parameter is implicit `any`) and `ProjectDetailPage.tsx:249` (`labels` is unused). Do not fold those UI fixes into this persistence change. Require that implementation adds no diagnostics; report these three unchanged baseline errors separately.

Finish with `git diff --check` and inspect the diff for unrelated UI, RLS, action-runner, or schema changes.

## Acceptance criteria

- The workflow editor's create, update, and delete each issue one RPC write request rather than multiple PostgREST table writes. Direct authenticated table writes remain outside this atomicity guarantee.
- A database error after a parent write rolls back the parent and every action-row change in that same RPC.
- Update with omitted actions does not touch action rows. Update with an empty array soft-deletes active actions. Replacement preserves action JSON and ordering.
- Delete soft-deletes the parent and active actions in one transaction using one timestamp.
- Missing update targets fail before action writes. Missing delete targets remain a no-op and do not touch children.
- The RPC runs with `SECURITY INVOKER`; existing RLS remains in force; only authenticated callers receive execute permission.
- The TypeScript module continues to expose its existing operation names and input types. Create/update return `void`; all current callers compile and use query invalidation for refreshed data.
- Existing read behavior, soft-delete storage, action execution, trigger behavior, editor layout, and toast messages remain unchanged. RPC failures continue through the existing error toast; a successful write no longer turns into a mutation error because its redundant post-write read failed.
- Existing unit, browser, and database checks pass. Typecheck adds no diagnostics beyond the three recorded baseline errors, and the diff contains no unrelated work.

## Risks and explicit scope limits

- **Atomicity applies to the application write path.** Authenticated users retain the existing direct table grants and RLS policies. A client that bypasses `src/apps/kb/src/api/workflows.ts` can still issue separate direct table writes. The action table's RLS checks the row's organisation and project, but does not require those keys to match the referenced rule; the workflow trigger selects actions by `rule_id` alone. An editor who knows another rule's UUID can therefore create a cross-rule action through the direct table API. This pre-existing gap is not fixed by these RPCs. They also do not repair existing mismatched rows: an update replaces only children with the parent's organisation/project IDs, while the trigger still selects an active child by `rule_id` alone. An existing mismatched action can therefore remain eligible to run while its parent is active. Removing direct grants or adding rule-scope enforcement is a separate security change.
- **Existing partial data is not repaired.** This migration does not detect, backfill, delete, or guess at historical rules/actions. Any required cleanup is a separately reviewed data change.
- **Read refresh is not part of the write transaction.** Once the RPC succeeds, the database write has committed. A later query refresh can fail independently, but it will not leave the rule/actions partially written. The mutation result no longer depends on a redundant direct read.
- **Future callers must use the shared operations.** Repository search found the workflow editor as the only application write path. Route any new first-party caller through these TypeScript operations.
- **Do not turn this into action-config validation.** Keep `config` unchanged and retain the existing database `action_type` check. The JSON has no shape constraint. `kb.apply_workflow_action` runs as `SECURITY DEFINER`; it casts profile and state IDs but does not verify that a profile belongs to the issue's organisation or that a state belongs to the issue's project. Bad UUID/date values can also abort a later issue transition. Relative `days` text is cast to an integer and added to `CURRENT_DATE`; an offset outside integer range raises during the cast, and an in-range large integer can still overflow PostgreSQL's date range. The existing issue-team check in `supabase/migrations/20260629090000_open_kb_team_members_issue_teams.sql:77-106` does reject a team from another organisation. These reference-scope and config-validation gaps are pre-existing and need a separate security change; this RPC must not claim to fix them.
- **Transaction error messages may be database errors.** Preserve existing toast handling and avoid leaking the full action config in new logs. Do not swallow errors merely to make the UI report success.
