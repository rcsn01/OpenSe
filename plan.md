# Implementation plan — One module owns the Workflow Rule action contract

**Status:** Ready to implement; the design tree below is fully resolved (every clarification question answered with its recommended answer).
**Scope:** Candidate 1 from the 2025-09-28 architecture review. One TypeScript module owns the Workflow Rule action contract in all its forms; the database validator stays as the backstop; the shared case set gets a typed home with bidirectional parity enforcement.
**Domain language:** Workflow Rule, Issue, Project, and State are defined in `CONTEXT.md`. This plan names a new architectural concept, **Workflow action contract**, which has been added to `CONTEXT.md`.

## 1. Current state and friction

The Workflow Rule action contract — which action configs are valid and which field a violation is reported against — is implemented across six files:

| Location | What it holds | Lines |
|---|---|---|
| `src/apps/kb/src/types/index.ts` (161–253) | Action/rule types, config shapes, wire inputs | ~90 |
| `src/apps/kb/src/lib/workflowUtils.ts` | TS config contract (`parseWorkflowAction`), rule draft contract (`parseWorkflowRuleInput`), labels + summaries | 266 |
| `src/apps/kb/src/api/workflows.ts` (48–83, plus the `parseWorkflowAction` import at line 1) | Read-side row contract: `parseWorkflowRuleActionRow` re-runs `parseWorkflowAction` plus hand-rolled row-field type checks, with its own copy of `isRecord` | ~37 |
| `supabase/migrations/20260630100000_open_kb_workflow_action_contract.sql` | The DB backstop `kb.validate_workflow_action_config` — same shape rules re-expressed in plpgsql, plus referential checks the TS side deliberately does not do (member seats, org/project scope, state references) | 852 |
| `supabase/tests/open_kb_workflow_action_config_test.sql` | The shared case set (63 cases: 15 accepted, 48 rejected) as a dollar-quoted JSONB block, run against the DB validator through direct table writes (the row trigger); the same file separately exercises the validator through RPC writes and execution with its own fixtures | 802 |
| `src/tests/tests/fixtures/openKb.ts` (575–654) | Playwright fixture re-implements the three RPC write semantics (create, update as soft-delete + re-insert, delete as soft-delete — with sort-order defaulting in the first two) | ~80 |

Specific friction:

1. **Two TS modules split one contract.** `api/workflows.ts` re-validates every action row on read using `parseWorkflowAction` — the same function the panel used to validate the draft before writing — plus a hand-rolled row-shape check and a second copy of `isRecord`. A new action type touches only the types and `workflowUtils.ts` (`api/workflows.ts` has no per-type code); a change to the row contract's field checks or error strings, though, means editing a fetch module that duplicates the parser call and `isRecord`.
2. **The case set's only TS home is a regex over SQL.** `lib/__tests__/workflowUtils.test.ts` reads the pgTAP file across six `../` segments and regexes the dollar-quoted block out of the SQL text to run its cases against `parseWorkflowAction`. It works and is enforced by the test suites whenever they run (this repo has no CI workflow that runs tests — `.github/workflows/` holds only the manual publish workflow), but the direction of truth is one-way (SQL → TS): a case added to a TS test inline `it` block never reaches the pgTAP suite, and a TS developer would not naturally look inside a pgTAP file for the canonical case set.
3. **The sort-order default has three owners.** `parseWorkflowRuleInput` assigns `(index + 1) * 10`; both write RPCs in migration `20260630090000` (create and update) default to `ordinality * 10`; the Playwright fixture defaults to `(index + 1) * 10` at both its create and update mirrors. All three owners agree today only by convention.
4. **The fixture's RPC mirror is undocumented.** Nothing in `openKb.ts` points at the migration whose transactional semantics it mirrors; a semantics change on either side drifts silently.

What already works and must not be regressed: the 63 shared cases run against **both** implementations — the TS parser (via the readFileSync test) and the DB validator (via pgTAP) — and assert identical accept/reject verdicts and error fields. That is a real, working parity mechanism; this plan keeps it and makes it bidirectional instead of replacing it.

## 2. Recommended decisions (applied)

The design tree, walked to completion with recommended answers adopted:

❓ **Q1 — What is the deepened module?**
➡️ One TypeScript module owns the action contract in all three of its forms: **draft form** (panel draft → RPC input, `parseWorkflowRuleInput`), **config form** (`parseWorkflowAction` — shared by write validation and row parsing), and **row form** (DB row → domain object, `parseWorkflowRuleActionRow`, moved from `api/workflows.ts` verbatim). The labels and summaries stay: they render contract knowledge for the UI, so adding an action type means touching one module.

❓ **Q2 — Where does it live, and what is it called?**
➡️ `src/apps/kb/src/lib/workflowContract.ts`, renamed from `workflowUtils.ts`. "Utils" is a junk-drawer name; the module owns a named concept from `CONTEXT.md`. The rename costs two consumer imports and two test-file paths, caught by typecheck. The case set lives beside it in `src/apps/kb/src/lib/workflowContract.cases.ts` — a typed, importable fixture, not a regex over SQL.

❓ **Q3 — Where does the shared case set live, and which direction is authoritative?**
➡️ Both homes stay, and a parity test pins them together. The TS fixture is the TS-side source of truth (typed, no filesystem); the pgTAP block stays authoritative for the database (migrations and pgTAP are immutable history, and `CONTEXT.md` records the contract as "DB-side rules with pgTAP-tested contracts"). A parity test extracts the pgTAP block (the existing regex, kept) and asserts **deep equality** — same ids, same `action_type`, same `config`, same `accepts`, same `error_field`. A case added on either side alone fails the Vitest suite until mirrored. No code generation, no SQL-side file reading.

❓ **Q4 — Does the row parser keep its behavior?**
➡️ Yes, byte-identical. It throws `Error` with the same messages, so `fetchProjectWorkflowRules` still rejects the whole project query when one action row is malformed (pinned by the existing `api/__tests__/workflows.test.ts`). Fail-fast is the deliberate interface; returning a result and letting the caller map errors would move policy out of the module for no gain.

❓ **Q5 — What stays behind the database seam?**
➡️ Everything the TS side cannot check: referential validation (member seats, scope, state references), write atomicity (the RPCs in migration `20260630090000`), and execution (`apply_workflow_action`, `run_issue_workflow_rules`). The DB validator is the backstop, per `CONTEXT.md`. The TS module is deliberately shape-only — pinned by the existing test "accepts a shape-valid subtask state ID without resolving it".

❓ **Q6 — Does the Playwright fixture import the contract module?**
➡️ No. `src/tests` sits outside the pnpm workspaces (`src/package.json` lists only `apps/*` and `packages/*`); `src/tests/tests/tsconfig.json` includes only `./**/*.ts`, and nothing in it imports a kb app package. Importing app source would add package coupling to kill one duplicated expression. The fixture keeps its local sort-order default and RPC mirror, annotated with the source-link comment naming the migration and the contract module (see §4). Residual drift risk, accepted and documented.

❓ **Q7 — Do TS and DB error messages converge?**
➡️ No. They have different audiences: TS errors are `{field, message}` shown in a toast; DB exceptions are row-id'd server errors. The shared contract is accept/reject parity plus `error_field` identity — which is exactly what the case set encodes. Message-text unification would churn every case for no leverage.

❓ **Q8 — Does the panel's draft logic move?**
➡️ No. `emptyAction`/`toDraftAction`/`toDraftActions` are UI state shaping; only the import path changes. The `toDraftAction` switch is all-branches-identical ceremony, but it preserves discriminated-union correlation for `DraftAction`; leave it.

❓ **Q9 — Is this candidate 2 in disguise?**
➡️ No, and the boundary is explicit: `api/workflows.ts` keeps its direct `supabaseClient` import, its `normalizeSingle` copy, and the hand-rolled invalidation in `useWorkflows.ts`. Migrating those across the `KbClient` seam is candidate 2. This plan only moves contract logic out of the fetch module, which makes that later migration smaller.

## 3. Target design

### 3.1 The contract module

`src/apps/kb/src/lib/workflowContract.ts` — pure, no I/O, no React, no Supabase. Its only imports are types from `../types`. Interface:

```ts
// Presentation of contract knowledge (unchanged behavior)
export const workflowActionLabels: Record<WorkflowActionType, string>
export const workflowTriggerLabels: Record<WorkflowTriggerEvent, string>
export const summarizeWorkflowAction(action: WorkflowRuleAction): string
export const summarizeWorkflowTrigger(rule: WorkflowRule, statesById: Map<string, IssueState>): string

// Config contract — shared by the draft path and the row path
export type WorkflowActionParseError = { field: string; message: string }
export type WorkflowActionParseResult =
  | { ok: true; value: WorkflowRuleActionInput }
  | { ok: false; error: WorkflowActionParseError }
export const parseWorkflowAction(actionType: unknown, configValue: unknown): WorkflowActionParseResult

// Draft contract — panel draft → RPC input (sort_order = (index + 1) * 10 stays inline)
export type WorkflowRuleDraftInput = { … }   // unchanged
export type WorkflowRuleParseResult = { … }  // unchanged
export const parseWorkflowRuleInput(draft: WorkflowRuleDraftInput): WorkflowRuleParseResult

// Row contract — DB row → domain object, moved verbatim from api/workflows.ts.
// Throws Error on any malformed field; the fetch layer lets that reject the whole query.
export const parseWorkflowRuleActionRow(row: unknown): WorkflowRuleAction
```

`parseWorkflowRuleActionRow` moves byte-identically, with every error string (`Invalid workflow action %s: …`) unchanged. It does not bring its own `isRecord`: the moved `workflowUtils.ts` content already contains a character-identical copy, so a second declaration would not compile — the moved function reuses that existing helper. The sort-order rule `(index + 1) * 10` stays inline in `parseWorkflowRuleInput` (one call site; extracting a one-use helper is ceremony).

### 3.2 The case fixture

`src/apps/kb/src/lib/workflowContract.cases.ts`:

```ts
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
  // …
]
```

The 63 cases are copied exactly (ids, configs, `accepts`, `error_field`) from `supabase/tests/open_kb_workflow_action_config_test.sql`. The fixture is the TS-side source of truth; the pgTAP block remains the database-side home.

### 3.3 The parity test

In `src/apps/kb/src/lib/__tests__/workflowContract.test.ts`, three contract tests over the shared case set:

1. **Config parser runs the shared cases.** For every case: `parseWorkflowAction(action_type, config)` succeeds iff `accepts`; on success the action type and config echo back; on failure `error.field` equals the case's `error_field`.
2. **Row parser runs the shared cases.** Wrap each case's config in a valid row shell (well-formed id, organisation_id, project_id, rule_id, integer sort_order, string created_at, null-or-string updated_at/deleted_at). Accepted cases parse into a `WorkflowRuleAction` with the row fields and case config preserved; rejected cases throw a message containing the case's `error_field`.
3. **The TS fixture and the pgTAP block are in lockstep.** The existing regex extraction (kept, including its "exactly one block" assertion) reads the SQL file, and the parsed SQL cases and `workflowActionContractCases` are compared with deep equality after sorting by id. The existing id assertions stay on the extracted SQL cases — ids are non-empty strings and unique — since uniqueness is what makes the sort-and-compare deterministic. Any case added, edited, or removed on one side alone fails this test.

The existing readFileSync test is restructured into tests 1 and 3 — same enforcement, plus the reverse direction. The fixture import replaces the JSON parse of the SQL text as the case source for test 1.

### 3.4 Callers after the change

- `ProjectWorkflowPanel.tsx`: import path only (`../../lib/workflowUtils` → `../../lib/workflowContract`). No behavior change.
- `api/workflows.ts`: imports `parseWorkflowRuleActionRow` from the contract module; deletes `parseWorkflowRuleActionRow`, its `isRecord`, and its `parseWorkflowAction` import (~37 lines: lines 48–83 plus the import). Fetch shaping, RPC calls, `normalizeSingle`, and error mapping are untouched.
- `useWorkflows.ts`: untouched.
- The fixture `openKb.ts`: the source-link comment added above the RPC mirror block (see §4).
- Database: no migrations, no pgTAP edits, no RPC changes.

After this change, understanding the TypeScript side of the Workflow Rule action contract is one module plus one fixture file. The six-file bounce is: contract module → case fixture → (parity-tested) pgTAP block → DB validator, with the DB direction documented rather than duplicated.

## 4. Files and expected edits

| File | Change |
|---|---|
| `src/apps/kb/src/lib/workflowContract.ts` | **New (rename + absorb).** Content of `workflowUtils.ts` moved unchanged, plus `parseWorkflowRuleActionRow` copied verbatim from `api/workflows.ts`. Its `isRecord` is character-identical to the one already in `workflowUtils.ts` — keep a single copy. Header comment states the module's ownership and the DB backstop relationship. |
| `src/apps/kb/src/lib/workflowUtils.ts` | **Delete.** Replaced by the module above. |
| `src/apps/kb/src/lib/workflowContract.cases.ts` | **New.** The 63 shared cases as a typed fixture, copied verbatim from the pgTAP block. |
| `src/apps/kb/src/lib/__tests__/workflowContract.test.ts` | **New (rename + extend of `workflowUtils.test.ts`).** Keeps summarize/parse tests; restructures the shared-case test into the three contract tests in §3.3; adds the row-contract unit tests from §6 (valid row, non-object row, every malformed row-field family, malformed config inside a valid row). Keeps `@vitest-environment node`. |
| `src/apps/kb/src/lib/__tests__/workflowUtils.test.ts` | **Delete.** |
| `src/apps/kb/src/api/workflows.ts` | Import `parseWorkflowRuleActionRow` from `../lib/workflowContract`; delete the moved function, `isRecord`, and the `parseWorkflowAction` import. Everything else unchanged. |
| `src/apps/kb/src/components/projects/ProjectWorkflowPanel.tsx` | Import path change only. |
| `src/tests/tests/fixtures/openKb.ts` | Comment above the RPC mirror: names the mirrored migration (`20260630090000_open_kb_atomic_workflow_rule_writes.sql`) and the contract module, and states the sort-order rule `(index + 1) * 10` must stay in lockstep. No code change. |
| `CONTEXT.md` | Already updated: "Workflow action contract" term added to Architectural concepts. |

**Untouched:** `types/index.ts`, both workflow migrations, all pgTAP files, `useWorkflows.ts`, the Playwright specs, the `KbClient` port and adapters, every other app.

## 5. Implementation sequence

### Phase 1 — Consolidate the contract module

1. Create `src/apps/kb/src/lib/workflowContract.ts` with the full content of `workflowUtils.ts` plus `parseWorkflowRuleActionRow` copied verbatim from `api/workflows.ts`. Do not copy `isRecord` — the module already has a character-identical helper, and a second declaration would not compile. Delete `workflowUtils.ts`.
2. Update the two consumer imports (`ProjectWorkflowPanel.tsx`, `api/workflows.ts`) and trim `api/workflows.ts` of the moved code.
3. Rename the test file to `workflowContract.test.ts`, fix its import, and run the focused suite plus typecheck before proceeding: `pnpm --dir src/apps/kb test -- src/lib/__tests__/workflowContract.test.ts src/api/__tests__/workflows.test.ts` and `pnpm --dir src/apps/kb typecheck`. All existing assertions must pass unchanged at this point.

### Phase 2 — Give the case set a typed home

1. Extract the 63 cases from the pgTAP block into `workflowContract.cases.ts`, copying verbatim (verify with a quick `python3 -c` JSON comparison before wiring the test if helpful).
2. Restructure the shared-case test into the three contract tests in §3.3: fixture → config parser, fixture → row parser, fixture ⇔ pgTAP parity.
3. Run the focused suite again; the parity test must pass on the verbatim copy.

### Phase 3 — Annotate the fixture mirror

1. Add the source-link comment above the RPC mirror block in `openKb.ts` (no code changes).

### Phase 4 — Verify the finished slice

From narrow to broad:

1. `pnpm --dir src/apps/kb test` (full KB Vitest suite).
2. `pnpm --dir src/apps/kb typecheck`.
3. `pnpm --dir src/apps/kb lint` — the new files must clear the same gate as the rest of the app (currently green).
4. `pnpm --dir src db:test` — proves the database contract is untouched (no SQL changes were made).
5. Optional regression when local prerequisites are available: `pnpm --dir src exec playwright test --config=tests/tests/playwright.config.ts --project=kb-chromium`. No visible UI or wire behavior changed, so this is regression only.

## 6. Test cases and observable contracts

### Shared case set (63 cases)

- Every case run through `parseWorkflowAction`: `ok` equals `accepts`; accepted configs echo `action_type` + `config`; rejected cases report the exact `error_field`.
- Every case wrapped in a valid row shell and run through `parseWorkflowRuleActionRow`: accepted cases return a `WorkflowRuleAction` preserving row fields and config; rejected cases throw, message containing the case's `error_field`.
- Parity: the pgTAP file contains exactly one case block; its parsed cases deep-equal `workflowActionContractCases` (sorted by id), including `action_type`, `config`, `accepts`, and `error_field`.

### Row contract (moved, unchanged)

The first three bullets are new unit tests in `workflowContract.test.ts`; the last bullet is the existing `api/__tests__/workflows.test.ts`, unchanged.

- A valid row parses; a non-object row throws `'Invalid workflow action response: expected an object'`.
- Each malformed row-field family throws `'Invalid workflow action <id>: …'`: missing/non-string `id`, non-string `organisation_id`/`project_id`/`rule_id`, non-number or non-integer `sort_order`, non-string `created_at`, and non-null-non-string `updated_at`/`deleted_at`.
- A malformed config inside an otherwise valid row throws with the config's error field, exactly as `parseWorkflowAction` reports it.
- The existing api test still passes: one malformed action row rejects the entire `fetchProjectWorkflowRules` promise.

### Draft and presentation contracts (unchanged)

- `parseWorkflowRuleInput` keeps its current verdicts for name, trigger, `state_id`, empty actions, and assigns `sort_order` 10, 20, 30… in order.
- `summarizeWorkflowAction`/`summarizeWorkflowTrigger` keep their current strings (existing tests unchanged).

## 7. Risks and mitigations

| Risk | Mitigation |
|---|---|
| The case copy diverges from the pgTAP block during extraction | Copy verbatim and let the parity test (deep equality) prove it immediately; the test fails on any value-level difference — id, `action_type`, `config`, `accepts`, or `error_field`. |
| The row parser drifts while moving | Move code verbatim; the existing api test pins the fail-fast invariant and the new row tests pin every error string. |
| The regex over SQL is brittle | It already asserts "exactly one block" and throws loudly; it tolerates whitespace and its failure is a red test, not silent drift. |
| Parity blocks a case that is only meaningful on one side | Rule: the shared block holds shape-level cases only — both implementations must be able to rule on every case. Referential-only checks (seats, scope, states) stay in the pgTAP suite's dedicated fixtures, outside the block, as they are today. |
| The module rename breaks an import the grep missed | `pnpm --dir src/apps/kb typecheck` after Phase 1; the old path is deleted, so nothing can silently keep importing it. |
| The fixture mirror drifts later anyway | Accepted residual risk, now documented at the mirror with named sources on both sides; full deduplication belongs to a test-fixture-seam effort, not this slice. |
| Adding a new action type later | Documented path: types → one arm each in `parseWorkflowAction`/`summarizeWorkflowAction`/labels → new cases in the fixture → parity forces the pgTAP block → pgTAP forces the DB validator. One TS module, one SQL function, one shared case set. |

## 8. Out of scope

- Migrating `api/workflows.ts` onto the `KbClient` seam, or `useWorkflows.ts` onto `invalidates`/`bindMutation` (candidate 2).
- Any change to migrations, the DB validator, RPCs, or pgTAP files.
- New action types, new trigger events, or contract rule changes.
- Unifying TS and DB error message text.
- Panel draft-model refactors.
- Extracting shared fixture helpers between `openKb.ts` and `mockSupabaseSession.ts` (test-fixture seam, a separate candidate).
- Editing other applications or the shared UI package.

## 9. Definition of done

1. One module, `src/apps/kb/src/lib/workflowContract.ts`, owns the action contract in draft, config, and row form, plus labels and summaries; `api/workflows.ts` contains no contract logic and `lib/workflowUtils.ts` no longer exists.
2. The 63-case set lives in `workflowContract.cases.ts` as typed data; the pgTAP block still runs the same cases against the DB validator.
3. Parity is enforced bidirectionally: adding, editing, or removing a case on either side alone fails the Vitest suite.
4. Row-parser behavior is byte-identical: all pre-existing tests pass unchanged, and the new row tests pin every error string.
5. The Playwright fixture's RPC mirror carries the source-link comment naming the migration and the contract module, and stating the sort-order lockstep.
6. `CONTEXT.md` defines "Workflow action contract."
7. `pnpm --dir src/apps/kb test`, `pnpm --dir src/apps/kb typecheck`, `pnpm --dir src/apps/kb lint`, and `pnpm --dir src db:test` pass; the kb Playwright project passes when its local prerequisites are available.