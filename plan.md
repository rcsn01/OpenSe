# Implementation plan: remove inert Open-KB actions

**Status:** Implemented and verified.

**Decision status:** All design decisions are closed using the recommended answers, as requested. No clarification remains open.

**Selected candidate:** Option 1, remove controls with no command behind them from Issue detail and Project Timeline.

**Goal:** Remove visible actions that do nothing. Keep every working action and the existing `IssueDetailContent` and `ProjectTimeline` interfaces unchanged. Do not replace missing behavior with disabled controls, tooltips, placeholder handlers, or new modules.

## 1. Scope

### In scope

- Remove inert Issue detail toolbar actions from `IssueDetailToolbar.tsx`.
- Remove the inert project-metadata action and the nonfunctional Subtasks placeholder section from `IssueDetailSections.tsx`.
- Keep only the working Add task action in `ProjectTimelineToolbar` in `ProjectTimeline.tsx`.
- Add UI tests through the existing production modules and their current test surfaces.
- Extend the existing Open-KB Playwright interaction coverage to check the visible Issue detail and Timeline flows.

### Out of scope

- Implementing Share, More issue actions, subtask creation, project metadata editing, Timeline filters, sorting, grouping, options, search, or task-creation options.
- Replacing removed actions with disabled controls or "coming soon" copy.
- Searching the rest of OpenSe for unrelated inert or incomplete UI and changing it as part of this task.
- Changing Issue commands, query hooks, cache behavior, permissions, routes, database contracts, or workflow-rule behavior.
- Changing project, module, or cycle data shown in Issue detail.
- Reworking the Timeline date model, grouping, scrolling, issue bars, or blocker connectors.
- Adding modules, public props, adapters, dependencies, or new seams.
- Updating `CONTEXT.md` or adding an ADR. Issue and Project already exist in the glossary, and this work names no new domain concept.

## 2. Baseline state and evidence

The table records the source and tests before implementation. Its line ranges refer to that baseline; the edits below changed those line numbers.

| Location | Evidence | Consequence |
| --- | --- | --- |
| `src/apps/kb/src/components/issues/issue-detail/IssueDetailToolbar.tsx:63-71,87-89` | The toolbar renders Add assignee, Share, and More issue actions without an event handler. The Add assignee row in the main Issue form has its own working selector and command in `IssueDetailSections.tsx:83-107`. | The toolbar duplicates one available action and advertises two others that cannot run. Remove these toolbar controls, not the real assignee flow. |
| `src/apps/kb/src/components/issues/issue-detail/IssueDetailSections.tsx:165-187` | The project and module/cycle information is rendered from the Issue and concern modules. The Add project metadata button at lines 168-171 has no handler. | Keep the displayed project, module, and cycle information. Remove only the inert button. |
| `src/apps/kb/src/components/issues/issue-detail/IssueDetailSections.tsx:207-215` | The Subtasks section has an Add subtask button with no handler and static "Type to add a subtask..." text. The module does not load or create child Issues for this section. | The whole section is a placeholder, not a working empty state. Remove the section rather than leaving a heading with no content. This does not change any Issue data or workflow-rule support for creating subtasks elsewhere. |
| `src/apps/kb/src/components/projects/project-timeline/ProjectTimeline.tsx:53-92` | Add task options, Filter, Sort, Group, Options, and Search tasks have no handlers. Add task alone calls the required `onCreateIssue` callback. | Leave Add task as the Timeline's only toolbar action and remove the other six controls. |
| `src/apps/kb/src/pages/projects/ProjectDetailPage.tsx:565-575,705-712` | Project detail passes a callback that opens the existing Create Issue dialog. The Timeline route is rendered from the `timeline` section. | Keep this parent behavior untouched. The working Timeline action already has a real command path. |
| `src/apps/kb/src/components/issues/issue-detail/IssueDetailContent.tsx:28-90` | Issue detail owns the existing draft provider and composes the toolbar and sections. It supports expanded and pane modes, with `hideToolbar` for one pane path. | Keep this composition and its interface unchanged. Test the removal through `IssueDetailContent`, not a new test-only seam. |
| `src/apps/kb/src/components/issues/issue-detail/__tests__/IssueDetailContent.test.tsx:218-251` | The existing test covers expanded and pane modes plus working actions, but does not assert that the inert controls are absent. Its default member-profile query returns no available assignees. | Extend the existing test surface to guard against these placeholders returning. In that default fixture, an Add assignee button can only be the inert toolbar copy. |
| `src/apps/kb/src/components/projects/project-timeline/__tests__/ProjectTimeline.test.tsx:101-174` | Current tests cover Timeline dates, links, colors, and blocker connectors. They do not exercise the toolbar or `onCreateIssue`. | Add coverage for the remaining toolbar action, its callback, and the empty-Timeline state. |
| `src/tests/tests/apps/kb/interactions.spec.ts:42-84` | The browser suite already creates tasks and edits/comments on an Issue. It has no Timeline toolbar flow. | Add browser coverage for the removal and verify Add task still opens the existing Create Issue dialog. |

Before implementation, each targeted no-op control had no handler or state transition, so removing it removed no working command. The Subtasks placeholder was removed as a whole because its prompt advertised an editing path that was not implemented. The Issue detail and Project Timeline modules still own their real interactions.

## 3. Closed design tree

| Decision | Adopted answer | Reason |
| --- | --- | --- |
| Which candidate is selected? | Remove inert controls from Issue detail and Project Timeline. | This is the selected Option 1 from the UI review and has no working behavior to preserve behind the removed controls. |
| Which Issue detail actions are removed? | Remove toolbar Add assignee, Share, More issue actions, and Add project metadata. Remove the Subtasks section, its Add subtask button, and its static prompt. | Each listed control has no handler. The Subtasks block has no query or command either. |
| What happens to assignee editing? | Keep the working Assignee row in the Issue form. Remove only the duplicate toolbar button. | The form row already binds the Assignee concern's selector and `addSelected` command. |
| What happens to Project metadata? | Keep the Projects heading, count, project name, module list, and cycle list. Remove only Add project metadata. | Those values are live content. The plus button has no behavior. |
| What happens to Timeline task creation? | Keep Add task, its `onCreateIssue` callback, and the existing dialog path. | `ProjectDetailPage` already owns the dialog and passes its open command into Timeline. |
| Which Timeline actions are removed? | Remove Add task options, Filter, Sort, Group, Options, and Search tasks. | None of these six controls has an event handler or state owner in `ProjectTimelineToolbar`. |
| Should missing actions be retained as disabled controls? | No. Remove them until they have commands. | A disabled control still advertises an action users cannot take, so leave it out until it works. |
| Should this work wire any of the controls instead? | No. | Implementing new Issue or Timeline features would expand the request and require separate product decisions. |
| Should the change add a reusable module or seam? | No. | The change deletes no-op presentation only. There is no varying behavior that justifies an adapter or new seam. |
| Which interfaces remain stable? | Keep `IssueDetailContent` and `ProjectTimeline` props unchanged. Keep `ProjectTimelineToolbar` private. | Existing callers already supply the required behavior through the current interfaces. |
| How should removal be tested? | Test rendered behavior through `IssueDetailContent` and `ProjectTimeline`, then exercise the Timeline task-creation path in Playwright. | The interface is the test surface; no private helper test or test-only adapter is needed. |
| Which layout adjustment is needed? | Preserve the surrounding page and toolbar dimensions. Give the remaining Timeline Add task button a full radius after removing its paired options button. | Its current left-only radius assumes a second adjacent button. This small styling adjustment keeps the remaining control visually complete. |
| Should scope expand to unrelated controls? | No. Limit edits to the three named modules and their focused tests. | Other views are outside this candidate and remain unchanged. |
| Does the domain glossary or ADR set change? | No. | The work uses existing Issue and Project language and makes no architecture decision that needs an ADR. |

## 4. Target behavior

### Issue detail toolbar

Keep the current working controls and their behavior:

- Back to list in expanded mode.
- Mark complete, including its pending and completed states.
- The current assignee avatar.
- Vote and favorite, including their pending and profile-disabled states.
- Copy issue link.
- Expand in pane mode when `onExpand` exists.
- Close when `onClose` exists.

Remove the no-op Add assignee, Share, and More issue actions controls. Remove the divider that separates Share from the following actions because Share will no longer be present. Keep `useAssigneesConcern` because the toolbar still reads its primary assignee for the avatar. Keep `useIssueDraft` for Mark complete.

The working Add assignee selector and command in the Issue form stay in place. Do not move that action into the toolbar or change its concern module.

### Issue detail sections

Keep the issue title and key, Due date, Status, Priority, Assignee, Dependencies, Project display, Modules and Cycles, Description, Attachments, advanced properties, connections, reactions, Save changes, and the Activity Feed and Comments unchanged.

Remove the Add project metadata button only. Keep the Projects heading and its existing count badge.

Remove the entire Subtasks section, including its heading, plus button, and "Type to add a subtask..." prompt. Do not replace it with a disabled input, empty-state message, or teaser. Keep the order and contents of the remaining Issue sections unchanged. They will naturally shift upward to close the space left by the deleted section.

### Project Timeline toolbar

Keep Add task and its current `onCreateIssue` callback. Keep the 56px toolbar height, border, left padding, and the existing button sizing and border treatment. Replace the button's left-only rounded class with the shared full-radius token, `rounded-[var(--radius-md)]`, after removing its adjoining options button.

Remove Add task options, Filter, Sort, Group, Options, and Search tasks. Remove their unused icon imports. Keep `ChevronDown`, which the Timeline also uses for module group rows, and keep `Plus` for Add task. Do not alter Timeline data calculations or markup outside this toolbar.

## 5. Files and changes

### Changed

- `src/apps/kb/src/components/issues/issue-detail/IssueDetailToolbar.tsx`
  - Delete the Add assignee button, Share button, separator, and More issue actions button.
  - Remove the now-unused `MoreHorizontal`, `Plus`, and `Share2` imports.
  - Preserve the avatar, concern hooks, working actions, conditions, and surrounding layout.
- `src/apps/kb/src/components/issues/issue-detail/IssueDetailSections.tsx`
  - Delete the Add project metadata button.
  - Delete the entire placeholder Subtasks section.
  - Keep the project count badge and all live project, module, and cycle data.
  - Keep `Plus`, which remains used by functional assignee, dependency, and attachment actions.
- `src/apps/kb/src/components/projects/project-timeline/ProjectTimeline.tsx`
  - Reduce `ProjectTimelineToolbar` to the working Add task button.
  - Remove its no-op options, filter, sort, group, settings, and search controls.
  - Remove imports used only by those controls: `ArrowUpDown`, `ListFilter`, `Search`, `SlidersHorizontal`, and `TableProperties`.
  - Keep `ChevronDown` for group rows, `Plus` for Add task, and the `onCreateIssue` interface.
  - Use a full-radius button and remove the now-unneeded split-button wrapper and empty right-hand toolbar group.
- `src/apps/kb/src/components/issues/issue-detail/__tests__/IssueDetailContent.test.tsx`
  - Add assertions that the expanded Issue detail does not render the removed controls, the Subtasks heading, the Add subtask button, or the static prompt.
  - In the current empty-member fixture, assert that the duplicate toolbar Add assignee action is absent. Do not use this assertion to remove or hide the functional Assignee row when members are available.
  - Assert the Projects heading and project name remain visible after removing its button; keep the existing assertions for Mark complete, Add dependency, Save changes, comments, and the expanded and pane contracts.
- `src/apps/kb/src/components/projects/project-timeline/__tests__/ProjectTimeline.test.tsx`
  - Add a test for the empty Timeline toolbar.
  - Assert that Add task is the only button, click it, and verify `onCreateIssue` is called once while the existing empty Timeline state remains visible. The shared `EmptyState` renders no buttons, so a screen-level button count checks the empty branch without a toolbar test seam.
  - Assert absence of Add task options, Filter, Sort, Group, Options, and Search tasks. Use screen-level role/name queries: the empty-state branch has no `project-timeline` test ID, and it needs no new test selector.
  - Import `fireEvent` from Testing Library and use `fireEvent.click` for the synchronous `onCreateIssue` callback assertion.
- `src/tests/tests/apps/kb/interactions.spec.ts`
  - Extend the Issue edit/comment flow to assert that Share, More issue actions, Add project metadata, the Subtasks heading, Add subtask, and the Subtasks prompt are absent.
  - Add a Timeline browser flow at `/projects/${PROJECT_ID}/timeline`. The existing fixture seeds one Issue, so the populated branch renders `data-testid="project-timeline"`; scope the six no-op absence assertions and Add task click to that section. Verify the existing New task dialog opens. The fixture's default tab rows omit Timeline, but the direct `timeline` route is supported by `routeTabKey`, so no tab fixture change is needed.
  - Do not assert that Add assignee is absent in this browser flow. The real Issue form can render a working button with that same accessible name when member choices exist.

### Leave unchanged

- `src/apps/kb/src/components/issues/issue-detail/IssueDetailContent.tsx` and its public props.
- `src/apps/kb/src/pages/projects/ProjectDetailPage.tsx`, including Timeline routing, the `onCreateIssue` callback, and Create Issue dialog state.
- Issue concern modules, query hooks, API modules, route definitions, database code, and Playwright fixtures.
- `CONTEXT.md` and `docs/adr/`.

No new files are required.

## 6. Implementation sequence

1. **Added regression assertions first.** The Issue detail and empty-Timeline unit assertions failed against the inert controls. Added Playwright checks for the Issue detail and Timeline production route.
2. **Removed the Issue detail affordances.** Deleted only the specified markup and unused imports. Preserved the functional Assignee row and other Issue detail actions.
3. **Simplified the Timeline toolbar.** Kept the existing Add task callback, removed the no-op markup and imports, and restored the button's full-radius shape.
4. **Ran focused tests.** Both modified Vitest files passed, with 9 tests total.
5. **Ran the full Open-KB checks.** The full suite, typecheck, and lint passed.
6. **Exercised the browser path.** All 12 KB interaction tests passed. The Timeline Add task flow opened the New task dialog at desktop width; the test also confirmed the button stays within a 390px viewport.
7. **Reviewed the diff.** Only the three source modules and their three test files changed alongside this plan. No new modules, dependencies, or unrelated behavior changes were introduced.

## 7. Verification commands

Run these from the `src/` workspace directory.

Focused UI tests:

```sh
pnpm --dir apps/kb test -- src/components/issues/issue-detail/__tests__/IssueDetailContent.test.tsx src/components/projects/project-timeline/__tests__/ProjectTimeline.test.tsx
```

Full Open-KB tests, typecheck, and lint:

```sh
pnpm --dir apps/kb test
pnpm --dir apps/kb typecheck
pnpm --dir apps/kb lint
```

Open-KB browser interaction tests:

```sh
pnpm exec playwright test --config=tests/tests/playwright.config.ts --project=kb-chromium tests/tests/apps/kb/interactions.spec.ts
```

The Playwright flow uses the existing Open-KB mock fixture and project route. It asserts that clicking Timeline Add task opens the existing New task dialog. The fixture already supplies the project and an Issue, so no database or fixture change was needed.

**Results:** focused tests passed (2 files, 9 tests); the full Open-KB suite passed (80 files, 339 tests); typecheck and lint passed; the KB interaction suite passed (12 tests).

## 8. Acceptance criteria

- Issue detail no longer renders the inert toolbar Add assignee, Share, or More issue actions controls.
- Issue detail no longer renders Add project metadata or the Subtasks placeholder section.
- The Project, Modules, and Cycles information remains visible and unchanged.
- The functional Assignee selector, Mark complete, Vote, Favorite, Copy issue link, Save changes, Dependencies, Attachments, Comments, Expand, Close, and Back actions remain available under their current conditions.
- Project Timeline renders Add task as its only toolbar action in both empty and populated states.
- Add task still calls `onCreateIssue`; through the production route, it still opens Create Issue.
- Project Timeline's date ranges, issue links, coloring, scrolling, module groups, and blocker connectors remain unchanged.
- No new interface, seam, adapter, dependency, domain term, or route is introduced.
- The focused tests, full Open-KB checks, and KB Playwright interaction tests pass.

## 9. Risks and constraints

- Removing these controls changed the visible layout intentionally. They had no command behind them, so their removal did not remove a working interaction.
- The Issue form retains the working Add assignee selector and command. The unit fixture has no available members, so its absence assertion identifies the removed toolbar copy without hiding the form action when member choices exist.
- Removing the Issue detail placeholder did not remove subtask capability. The workflow-rule `create_subtasks` action and stored `parent_issue_id` data remain unchanged; before removal, this section fetched and rendered neither.
- The Timeline Add task button was paired with a no-op options button. The remaining button now uses the full-radius class.
- The scope stayed limited to the named Issue detail and Project Timeline modules. Other views remain unchanged; the Project Issue List, for example, wires Filter, Sort, Group, Options, and Search to its view state.
