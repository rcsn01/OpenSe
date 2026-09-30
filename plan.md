# Implementation plan: collapse the Issue Properties Sidebar pass-through

**Status:** Implemented and verified

**Decision status:** The design decisions below use the recommended answers, as requested. No clarification remains open.

**Scope:** Remove the private `IssuePropertiesSidebarContent` prop bridge. Keep the exported `IssuePropertiesSidebar` component's `{ issue, organisationId }` caller prop shape and all visible behavior unchanged.

## 1. Goal

`IssuePropertiesSidebar` already has a small caller interface: `{ issue, organisationId }`. Its implementation binds the auth, Issue draft, query, and Issue concern state, then forwards twelve values through `IssuePropertiesSidebarContentProps` to a private renderer in the same file. That renderer has one caller.

Fold the private renderer into the exported Issue Properties module. Its implementation will own the existing hook bindings and JSX together. Delete the twelve-value private interface and the forwarding call. Keep the existing caller interface, Issue Draft context requirement, markup, and behavior.

This is a focused UI-layer refactor. It adds no module, adapter, domain term, dependency, or new runtime seam.

## 2. Current state and evidence

| Location | Evidence |
| --- | --- |
| `src/apps/kb/src/components/issues/IssuePropertiesSidebar.tsx` | `IssuePropertiesSidebarProps` contains `issue` and `organisationId`. The exported function binds `useAuth`, `useSubscriptionConcern`, `useVotesConcern`, `useAttachmentsConcern`, `useIssueDraft`, `useEstimatePoints`, and `useTeams`, then passes their values into a private renderer. |
| `src/apps/kb/src/components/issues/IssuePropertiesSidebar.tsx` | `IssuePropertiesSidebarContentProps` contains twelve forwarded values: `issue`, `organisationId`, estimate data and state, team data and state, two callbacks, `profileId`, and three concern results. |
| `src/apps/kb/src/components/issues/IssuePropertiesSidebar.tsx` | `IssuePropertiesSidebarContent` has one call site, in the same file. Its JSX is the Sidebar's only presentation implementation. |
| `src/apps/kb/src/components/issues/issue-detail/IssueDetailSections.tsx` | The only repository caller renders `IssuePropertiesSidebar` inside the advanced Issue detail area. The call passes only `issue` and `organisationId`. |
| `src/apps/kb/src/components/issues/issue-detail/IssueDetailContent.tsx` | `IssueDetailContent` wraps its body in `IssueDraftProvider`, which supplies the context required by `useIssueDraft`. The Sidebar must remain under that provider. |
| `src/apps/kb/src/components/issues/issue-detail/__tests__/IssueDetailContent.test.tsx` | Existing jsdom tests render the actual Issue detail path with the draft provider and mocked per-concept hooks. They cover attachment states and expanded/pane modes, but do not assert the Sidebar's basic content. |
| `src/tests/tests/apps/kb/interactions.spec.ts` | The existing `updates a task and adds a rich text comment` Playwright scenario opens a full Issue detail page and exercises its edit flow. It can cover opening the advanced Sidebar without adding a fixture. |

The private renderer has one same-file caller and no hook state or command implementations of its own. Its twelve props connect the hook-owning component to a renderer that contains the JSX and callback wiring. The smaller caller prop shape is already the real external seam. Removing the private renderer removes that internal prop translation, not the presentation or interactions, and does not create a test-only seam.

`CONTEXT.md` already defines the Issue concern module and the relevant Issue concepts. This change adds no domain term. No relevant ADR exists under `docs/adr/`.

## 3. Closed design tree

| Decision | Recommended answer adopted | Reason |
| --- | --- | --- |
| Which module should be deepened? | The exported `IssuePropertiesSidebar` module in `IssuePropertiesSidebar.tsx`. | It is the actual module used by the Issue detail surface and already has the small caller interface. |
| What should happen to `IssuePropertiesSidebarContent`? | Delete the private function and place its JSX in the exported function. | The helper has one same-file caller and no hook state or command implementations of its own. Its twelve props connect the hook-owning function to the JSX and callback wiring; keeping it preserves an internal prop seam without serving another caller. |
| Should the exported interface change? | No. Keep `{ issue: Issue; organisationId: string }`. | `IssueDetailSections` already calls the Sidebar with those two values. No caller should learn internal query or concern state. |
| What happens to the Issue Draft context requirement? | Preserve it unchanged. | `IssuePropertiesSidebar` calls `useIssueDraft`; its caller remains under `IssueDraftProvider` through `IssueDetailContent`. Do not add a provider, move the Sidebar, or hide this precondition behind a new adapter. |
| Which hooks move? | None move across modules. Keep the existing hook bindings in the exported function and render the existing JSX from that function. | This removes only the prop bridge. The existing hook ownership and ordering stay local. |
| Should the Sidebar groups also be flattened? | No. Keep `LabelsSidebarGroup`, `CyclesSidebarGroup`, `ModulesSidebarGroup`, `AssigneesSidebarGroup`, `MentionsSidebarGroup`, and `SidebarLinkGroup`. | These helpers have distinct concept behavior; `SidebarLinkGroup` is reused by four groups. Flattening them would spread repeated rendering logic rather than remove a pass-through. |
| Should the concern values be combined into a new model or prop record? | No. Delete the private renderer interface instead of replacing it with a twelve-field object. | A prop record would rename the same internal seam without reducing what its caller must assemble. |
| Where should the regression test run? | Through `IssueDetailContent`, the existing production caller path. | The real path supplies `IssueDraftProvider` and the query setup. A direct private-renderer test would keep the seam this refactor removes. |
| Should browser coverage use a new fixture? | No. Extend the existing Issue update Playwright scenario. | It already opens an Issue detail page and verifies the user's update flow. |
| Should layout, copy, or behavior change? | No. Preserve the DOM, order, labels, classes, disabled states, and callbacks. | The task is removal of internal forwarding, not a product or spacing change. |
| Should `CONTEXT.md`, an ADR, or shared UI change? | No. | Existing domain terms suffice; the shared shell and shared UI are outside this refactor. |

## 4. Target structure

Keep the exported prop type and call site:

```tsx
type IssuePropertiesSidebarProps = {
  issue: Issue
  organisationId: string
}

export const IssuePropertiesSidebar = ({ issue, organisationId }: IssuePropertiesSidebarProps) => {
  // Keep the existing auth, concern, draft, and query hook bindings here.
  return (
    // Move the existing <aside> and its contents here without changing them.
  )
}
```

Use the existing bindings in place of the former renderer props. Do not recreate `IssuePropertiesSidebarContentProps` or replace it with another record.

| Former renderer prop | Value in the merged function |
| --- | --- |
| `issue` | The `issue` function argument. |
| `organisationId` | The `organisationId` function argument. |
| `estimatePoints` | The result of `useEstimatePoints(organisationId, issue.project_id)`, defaulted to `[]`. |
| `estimatePointId` | `draft.estimatePointId`. |
| `teams` | The result of `useTeams(organisationId)`, defaulted to `[]`. |
| `teamId` | `draft.teamId`. |
| `onEstimatePointIdChange` | `draft.setEstimatePointId`. |
| `onTeamIdChange` | `draft.setTeamId`. |
| `profileId` | `user?.id ?? null` from `useAuth()`. |
| `subscription` | The result of `useSubscriptionConcern(issue, organisationId, profileId)`. |
| `voteConcern` | The result of `useVotesConcern(issue, organisationId, profileId)`. |
| `attachmentConcern` | The Sidebar's own result from `useAttachmentsConcern(issue, organisationId)`. |

The caller prop shape remains `{ issue, organisationId }`. Auth, Issue Draft, estimate/team query, and concern results stay inside the component; the Issue Draft provider requirement remains a caller precondition.

### Remove

- `IssuePropertiesSidebarContentProps`.
- The `IssuePropertiesSidebarContent` function.
- The `<IssuePropertiesSidebarContent ... />` forwarding call.
- `EstimatePoint` and `OpenKbTeam` from the type import. Both are used only by the private prop type being deleted.

### Keep

- `IssuePropertiesSidebarProps` with `issue` and `organisationId`.
- The current hook calls and their order.
- The `<aside>` markup and its class names.
- All existing group helpers, including the shared `SidebarLinkGroup`.
- The `IssuePropertiesSidebar` call in `IssueDetailSections.tsx` unchanged.
- The `IssueDraftProvider` location and its context invariant.

Do not split the merged function again solely to reduce its line count. Keep the existing concept-specific group components, because each owns its concern hook and rendering; keep `SidebarLinkGroup` shared by the four link groups.

## 5. Behavior and invariants to preserve

### Caller and context

- Keep the exported props exactly `{ issue, organisationId }`.
- Keep the Sidebar mounted at its current location inside `IssueDetailSections` and the advanced `<details>` content.
- Keep `IssuePropertiesSidebar` beneath `IssueDraftProvider` and continue to call `useIssueDraft` unconditionally.
- Do not move concern hooks to `IssueDetailSections` or `IssueDetailContent`.
- Do not make hooks conditional on whether the `<details>` element is open.

### Hook and state behavior

- Keep this unconditional hook sequence in `IssuePropertiesSidebar`: call `useAuth()`, derive `profileId = user?.id ?? null`, call `useSubscriptionConcern(issue, organisationId, profileId)`, `useVotesConcern(issue, organisationId, profileId)`, and `useAttachmentsConcern(issue, organisationId)`, then `useIssueDraft()`, `useEstimatePoints(organisationId, issue.project_id)` with `data: estimatePoints = []`, and `useTeams(organisationId)` with `data: teams = []`.
- Keep the Sidebar's own `useAttachmentsConcern` instance. `IssueDetailSections` separately calls the same hook for the main Attachments section. The query data is shared by its query key, but `selectedFile`, `fileInputKey`, and each mutation's pending state are local to their hook instances; do not reuse the main section's concern value.
- Keep passing `profileId` to subscription and vote concerns. Both Watch and vote buttons remain disabled when it is null.
- Keep team and estimate draft state in `IssueDraftProvider`; do not add local copies or change save behavior.
- Keep each concept group responsible for the concern it renders.

### Render behavior

Move the JSX without visual or interaction edits. Preserve:

- section order, labels, empty states, counts, values, and text fallbacks;
- classes, spacing, borders, responsive grid rules, and colors;
- button variants, disabled/loading states, accessible names, and form behavior;
- subscription and vote actions;
- attachment selection, upload, listing, download, removal, and pending states;
- team and estimate selection behavior;
- Cycles, Modules, Assignees, Mentions, and Labels groups;
- existing event handlers and their command arguments.

Do not modify shared UI, app shells, database code, query modules, Issue concern implementations, or any unrelated Issue detail surface.

## 6. Implementation sequence

### Phase 1: Add focused UI regression coverage

In `src/apps/kb/src/components/issues/issue-detail/__tests__/IssueDetailContent.test.tsx`:

1. Add a focused test that renders `IssueDetailContent` using the existing `renderIssueDetail` helper.
2. Open `Advanced properties and links` with the existing helper.
3. Assert representative Sidebar content and controls are visible: `Team`, `Estimate`, the `Watch` button, and the file input selected by its `Issue attachment` label. Use that labeled input rather than `Upload`, which can match both attachment presentations when a file is selected in the main section.
4. Keep using the existing auth, query, mutation, router, and `IssueDraftProvider` setup. Do not add mocks solely to call `IssuePropertiesSidebarContent`.
5. The four planned selectors passed against the current implementation before the refactor. They are now in the permanent focused test, which passes with 6 tests.

In `src/tests/tests/apps/kb/interactions.spec.ts`:

1. Extend the existing `updates a task and adds a rich text comment` scenario.
2. After navigating to the Issue detail page, open `Advanced properties and links`.
3. Assert `Team`, `Estimate`, and `Watch` are visible in the browser.
4. Continue the existing title/priority save and comment flow unchanged. This verifies that opening the Sidebar does not disrupt the main edit path.

### Phase 2: Delete the private prop bridge

In `src/apps/kb/src/components/issues/IssuePropertiesSidebar.tsx`:

1. Remove `IssuePropertiesSidebarContentProps`.
2. Change `IssuePropertiesSidebar` from a hook-binding wrapper into the function that returns the existing `<aside>` markup.
3. Move the existing `<aside>` JSX into that return, preserving its order and content verbatim.
4. Remove `IssuePropertiesSidebarContent` and its forwarding call.
5. Remove `EstimatePoint` and `OpenKbTeam` from the type import; both have no uses beyond the deleted private prop type. Keep `Issue` and `ReactNode`, which remain in use.
6. Do not edit the caller, concern hooks, group helpers, or context provider.

### Phase 3: Verify

Run the focused Vitest file, the full Open-KB Vitest suite, the Open-KB typecheck, targeted ESLint, and the existing Playwright Issue update scenario. Review the final diff for markup or behavior changes beyond the private prop bridge and the planned test assertions.

## 7. Verification commands

From the repository root:

```bash
pnpm --dir src/apps/kb test -- src/components/issues/issue-detail/__tests__/IssueDetailContent.test.tsx
pnpm --dir src/apps/kb test
pnpm --dir src/apps/kb typecheck
pnpm --dir src exec eslint --config apps/kb/eslint.config.js \
  apps/kb/src/components/issues/IssuePropertiesSidebar.tsx \
  apps/kb/src/components/issues/issue-detail/__tests__/IssueDetailContent.test.tsx \
  tests/tests/apps/kb/interactions.spec.ts
```

Run the existing browser scenario from `src` so its Playwright config and fixtures resolve. Invoke Playwright directly: the `test:e2e` script nests `pnpm exec`, and forwarding arguments with `--` passes that separator through as a positional Playwright test filter.

```bash
(cd src && pnpm exec playwright test \
  --config=tests/tests/playwright.config.ts \
  --project=kb-chromium \
  --grep "updates a task" \
  tests/tests/apps/kb/interactions.spec.ts)
```

The Playwright scenario passed both before and after the refactor. The post-implementation run, including the new Sidebar assertions, passed 1 test.

Run these final Git checks from the repository root:

```bash
git diff --check
git status --short
git diff -- src/apps/kb/src/components/issues/IssuePropertiesSidebar.tsx \
  src/apps/kb/src/components/issues/issue-detail/__tests__/IssueDetailContent.test.tsx \
  src/tests/tests/apps/kb/interactions.spec.ts
```

Post-implementation results: focused Vitest passed (6 tests), full Open-KB Vitest passed (75 files, 306 tests), typecheck passed, targeted ESLint passed, Playwright passed (1 test), and `git diff --check` passed.

## 8. Risks and safeguards

| Risk | Safeguard |
| --- | --- |
| The merged function becomes long and less readable. | Retain the concept-specific groups and `SidebarLinkGroup`; remove only the single-use forwarding helper. Review locality after the merge instead of adding replacement abstraction by default. |
| A hook is reordered or made conditional during the move. | Keep all existing bindings in place and move only the return JSX. Run the focused test and typecheck. |
| The Sidebar is rendered outside its required draft context in a test or caller. | Keep the existing caller and provider tree; exercise it through `IssueDetailContent`. |
| Markup or accessible names drift during the move. | Move JSX without redesign. Assert key labels/actions in Vitest and Playwright. |
| A type import becomes unused or a needed helper import is removed. | Remove `EstimatePoint` and `OpenKbTeam`, which are used only by the deleted private prop type; retain `Issue` and `ReactNode`; run targeted ESLint and typecheck. |
| Scope expands into concept groups or layout cleanup. | Leave those modules and all shared layout files unchanged. The target is only the private twelve-value prop bridge. |

## 9. Acceptance criteria

- No source file retains a definition, import, or call for `IssuePropertiesSidebarContentProps` or `IssuePropertiesSidebarContent`.
- `IssuePropertiesSidebar` retains its `{ issue, organisationId }` caller interface.
- The Sidebar is still rendered by `IssueDetailSections` under the same `IssueDraftProvider`.
- The hook order, concept ownership, DOM, styling, labels, and interactions are unchanged.
- The focused Issue detail UI test and all Open-KB tests pass.
- Open-KB typecheck and targeted lint pass.
- The existing Playwright Issue update flow opens the advanced Sidebar, sees its key controls, then completes the existing save and comment actions.
- The final diff contains no unrelated source or layout changes.
