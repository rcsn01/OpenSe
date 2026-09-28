# Implementation plan — Deep modules for the Issue detail surface

**Status:** Ready to implement; the design tree below is fully resolved (every clarification question answered with its recommended answer).
**Scope:** Candidate 1 from the 2026-09-28 architecture review: the Open-KB Issue detail surface (`src/apps/kb/src/components/issues/**`) is reorganised from one 1172-line module plus two pass-through children into per-concept deep modules that mirror the api layer's concept-module organisation. The api layer, the hooks layer, the KbClient port, every key factory, every invalidation, and every wire request are untouched. This is a UI-layer deepening only: same behaviour, same DOM, same toasts, same payloads (one pinned exception: per-surface picker selection state, Q17).
**Domain language:** Issue, Label, Assignee, Mention, Cycle, Module, Comment, Activity, Reaction, Subscriber, Vote, Blocker, Relation, External Link, Attachment, Member profile, Issue store, Concept module, KbClient port are defined in `CONTEXT.md`. This plan adds one term: **Issue concern module** (added to `CONTEXT.md` with this plan).

## 1. Current state and friction

The seam migration is done: the Issue store's seventeen concept modules sit behind the KbClient port, and sixteen per-concept hook files (`src/apps/kb/src/hooks/queries/issues/*.ts`, one file per concept except the deliberately hook-less `views` module) bind them. The friction has moved into the UI layer that consumes those hooks, and it is concentrated in one file.

`src/apps/kb/src/components/issues/issue-detail/IssueDetailContent.tsx` — 1172 lines, the app's largest module:

- It binds **57 concept hooks** (24 queries, 32 mutations) plus `useAuth` (hook imports :41–84, bindings :148–205). One module holds every Issue concept the surface can display.
- It owns **24 `useState`** fields (:206–233): six draft-form fields (title, priority, stateId, teamId, estimatePointId, description), 15 picker selections (selectedLabelId, selectedAssigneeId, selectedMentionId, selectedCycleId, selectedModuleId, selectedBlockerIssueId, selectedRelationIssueId, relationType, linkTitle, linkUrl, linkType, newLabelName, newLabelColor, selectedFile, fileInputKey), the composer pair (comment, commentEditorKey), and activityTab.
- It defines **29 command handlers** (:307–758) hand-rolling the same choreography — guard → `mutateAsync` → reset selection → `toast.success` → catch → `toast.error` (the two reaction toggles omit the success toast; the file-select handler is a plain setter). The file makes **34 mutation invocation sites** and **56 toast calls**.
- Understanding any one concept (how does adding a Label work?) requires reading this one file end to end; there is no locality: a Label bug, a Vote bug, and an Attachment bug all live in the same 1172 lines.

Its children are pass-throughs — interface ≈ implementation, the textbook shallow module:

- `IssuePropertiesSidebar.tsx` (440 lines) takes **62 props** (37 data/pending values, 25 callbacks; type at :88–150) and holds **zero internal state**. Every value arrives from the parent and is handed to JSX. It is not a module with an interface; it is the parent's body extracted into another file.
- `IssueConnectionsSection.tsx` (205 lines) takes **26 props** (:23–76), likewise zero internal state.

Only one module in the whole surface is tested: `issueDetailDerived.ts` (86 lines, 18 inputs → 7 Sets + 7 available lists + 3 current-row finders; one 120-line test). Everything else — every handler, every guard, every toggle branch, every payload — is reachable only by mounting 1172 lines. `src/apps/kb` has `@testing-library/react` installed and jsdom configured; the hooks layer already established the jsdom + `renderHook` + `QueryClientProvider` pattern (`hooks/queries/issues/__tests__/issue.test.tsx`, `hooks/queries/__tests__/bindings.test.tsx`) and `root-redirect.test.tsx` already mocks the auth hook — but no test anywhere mocks the per-concept hook files, and the issue-detail UI layer has no tests at all. The pattern this plan needs is absent.

Duplication, verified with line refs (each row is one concept rendered or built twice):

| Concept | Copy A | Copy B |
|---|---|---|
| Assignee add/remove | inline row in the form (:833–861) | sidebar group (sidebar :312) — plus a third surface, the toolbar avatar (:775) |
| Blocker add/remove | inline "Dependencies" row (:897–925) | `IssueConnectionsSection` blockers column (:89–118) |
| Attachment upload/remove | main-flow section (:981–1006) | sidebar group (sidebar :216) |
| Vote toggle | toolbar (:784) | sidebar (:171) |
| Favorite payload ≡ recent-visit payload | visit effect :283–296 | `handleToggleFavorite` :534–559 |
| Rich-text payload (`description_json/html/text`) | `handleSave` :307–322, `handleComment` :350–360 | `CreateIssueDialog` :86, :109 |
| `priorityOptions` | canonical `lib/issueFormatting.ts:11` | `CreateIssueDialog.tsx:15–21` local copy |
| "Is this Issue complete?" | `:278` (with draft-state variant) | five more copies elsewhere (candidate 2's finding; sites listed in §8) |

What already works and must not regress: the per-concept hook files (16 modules behind the barrel `hooks/queries/issues/index.ts`, which also re-exports `issueKeys`), `bindQuery`/`bindMutation`, the `issueKeys` registry, the pane/expanded dual-mode layout (`mode="pane"` hardcoded by the caller at `ProjectIssueListTable.tsx:772`, `hideToolbar` with it), the `key={issue.id}` remount contract at both callers (`pages/projects/issues/IssueDetailPage.tsx:25`, `ProjectIssueListTable.tsx:768`), and `issueDetailDerived.test.ts` while its module lives.

## 2. Recommended decisions (applied)

The design tree, walked to completion with recommended answers adopted:

❓ **Q1 — What is the deepened module: one `useIssueDetail` mega-hook, controller classes, or N per-concern modules?**
➡️ **N per-concept modules, mirroring the api layer.** A mega-hook is the current monolith minus JSX: same interface bloat, no locality (a Label change still touches the one file), no leverage. Controller classes (plain objects taking mutations as dependencies) would add a parallel shallow layer — their interface would nearly mirror the hook bodies they wrap, failing the deletion test. The app already knows the right decomposition: seventeen concepts, seventeen concept modules, sixteen hook files. The UI mirror is fifteen concern modules — fourteen for the concepts the detail surface actually renders, plus the Draft (Q4). A Label bug will live in exactly one file.

❓ **Q2 — How do surfaces get data without the 62-prop plumbing: parent fetches and threads props, or surfaces self-serve?**
➡️ **Surfaces self-serve; the react-query cache is the coordination seam.** The plumbing exists only because one parent fetches everything and pushes data down. With react-query, any surface can bind the same per-concept hooks cheaply: identical query keys mean one cache entry, deduped fetches, shared invalidation. Two surfaces showing Assignees each call `useIssueAssignees(organisationId, issue.id)`; a mutation from either invalidates and refetches both. The plumbing is deleted, not moved. This is the load-bearing insight of the whole plan: **no data and no callback is ever threaded through a parent again.**

❓ **Q3 — Where does shared command logic live when several surfaces need the same command (Assignee add exists in the inline row, the sidebar group, and the toolbar)?**
➡️ **In per-concept hook modules — "Issue concern modules" — instantiated independently by each surface.** `useAssigneesConcern(issue, organisationId)` returns the concern's whole record: items, available options, the selected-id state, `add`/`remove` commands, pending flags. The command body is written once, in the concern module; each surface that needs it instantiates the hook (react-query dedupes the data; the commands are pure functions over mutations). The concern module is the deep module: small uniform interface — `(issue, organisationId)` — lots of behaviour behind it.

❓ **Q4 — The six draft-form fields (title, priority, stateId, teamId, estimatePointId, description) render in two locations (main form and advanced panel) and submit together. Context, prop-threading, or immediate-mutate?**
➡️ **An Issue draft concern: a context provider plus hook owning the six fields, `save()`, and `markComplete()`.** Draft inputs render wherever they visually belong and read/write via `useIssueDraft()`. Prop-threading them is the old disease at smaller scale; immediate-mutate is a behaviour change (today those fields commit only on "Save changes") — a product decision, out of scope. The `key={issue.id}` remount at both callers remains the reset mechanism; the draft state is initialised once per mount, exactly like today's `useState` initialisers, with no reset effects. `markComplete` moves here too (it mutates the Issue and syncs the draft `stateId`, :337).

❓ **Q5 — Does `issueDetailDerived.ts` stay as the central derivation?**
➡️ **No — distribute it and delete it.** Keeping it central requires one place to hold all 18 inputs — which is the monolith's shape. Under self-service each concern derives its own available list in 2–3 lines (`Set` of linked ids + filter), and the three current-row finders move into their concerns. Its node test is replaced by per-concern tests that pin the same contracts — the `currentFavorite` finder's `name === 'issue' && issue_id === issue.id` rule explicitly. The deletion test flips from "earns keep" to "concentrates": its complexity reappears once per concern, behind that concern's interface.

❓ **Q6 — Which concern modules exist?**
➡️ Fifteen: fourteen concept concerns — **link-list concerns** (Cycles, Modules, Assignees, Mentions), **Labels** (a link-list plus the two-step create), **Subscription**, **Votes**, **Favorites**, **Reactions** (issue + comment, one module, two hooks), **Attachments**, **Blockers**, **Relations**, **External Links**, **Comments** (composer + submit) — plus the **Draft** (Q4). The toolbar's read of **Assignees** is the sidebar's concern re-instantiated, not a sixteenth module. Concepts with commands get concern modules; pure data reads (Activities, States-as-options via draft) are bound directly by the surface that renders them — a concern module whose implementation is one `useQuery` call would be a pass-through.

❓ **Q7 — The four link-list concerns are structurally identical (items, options, selected-id, add guard→mutate→reset→toast, remove, available-derivation, and four identical `SidebarLinkGroup` call sites). One generic factory or four explicit hooks?**
➡️ **One factory plus four records — the house rhythm.** `bindQuery`/`bindMutation`, the concept modules, and the `invalidates` records are all factory-plus-record; this is the same move. The machinery (state, guards, available-derivation, reset policy, toasts) is written once in `useLinkListConcern(config)`; each concern is a record of data: its per-concept hooks, payload builders, id/label accessors, and noun strings. The four current bodies are literally parallel (`handleAddCycle`/`handleAddModule`/`handleAddAssignee`/`handleAddMention` differ only in the id field name and the toast noun), so the duplication is proven, not speculative. A fifth link-list concept later is a record, not a copy. Labels composes the same machinery plus its create form.

❓ **Q8 — Do the toggles (Subscription, Votes, Favorites, Reactions) get the same factory?**
➡️ **No.** Each toggle is a three-line branch (`current ? remove(id) : add(payload)`) with divergent signatures (Favorites needs the personal-meta payload; Reactions take `(name, existingId)`; Comment Reactions take `(commentId, name, existingId)` and have no success toast). A shared abstraction's interface would be wider than each implementation — a shallow module. Four explicit tiny hooks, one per toggle concern (the reactions module exports its issue and comment hooks separately). The rule, applied consistently: abstract when the shared body is substantial (Q7: ~50 lines × 4), never when it is a guard clause.

❓ **Q9 — Where does the repeated try/catch/toast choreography live?**
➡️ **One helper, `commands.ts`.** `runIssueCommand(promise, { success?, error })` runs the mutation, toasts success when given, maps the error (`error instanceof Error ? error.message : error`), and returns success as a boolean so callers reset selection state only on success (today's semantics: resets sit inside the `try`, after `mutateAsync`). Deleting it returns 27 copies — it passes the deletion test. Node-tested with `sonner` mocked. Toast message strings move **into the concern modules** as data ('Label added' lives with Labels) — a central message registry would be a shallow indirection.

❓ **Q10 — Three payload builders are hand-rolled twice or thrice today. Where do they go?**
➡️ **Plain modules, node-tested, one home each:**
- `richTextToPayload(value: RichTextEditorValue | null)` → `components/editor/richTextPayload.ts`, returning `{ description_json: value?.json ?? null, description_html: value?.html ?? null, description_text: value?.text ?? null }`; consumed by Draft.save and Comments.submit (non-null values pass through unchanged) and (final phase) `CreateIssueDialog`'s two sites (:86 create, :109 save-draft), whose `?? null` fallbacks are preserved exactly.
- `buildIssuePersonalMeta(issue, identifier)` → `issue-detail/personalMeta.ts`; returns the shared `{title, description, status, route, identifier}` object; Favorites and the recent-visit effect spread it with `kind`/`projectId`/`issueId` — pinning today's parity between the two copies as a tested contract.
- `isIssueComplete(issue)` → `lib/issueCompletion.ts` (the base rule: `completed_at ∨ state.group_key === 'completed'`, no name-substring heuristic — the detail surface never had one); the draft composes it with the draft-state variant. This is the first home for candidate 2's missing rule; the view-shaping module will adopt it from here.

❓ **Q11 — How are concern modules tested, given no test today mocks the per-concept hook files?**
➡️ **jsdom + `renderHook`-style tests with the per-concept hook files `vi.mock`ed.** A shared test util (`issue-detail/__tests__/issueDetailTestUtils.tsx`) provides a `QueryClientProvider` wrapper and stub factories for query hooks (`{ data }`) and mutation hooks (`{ mutateAsync: spy, isPending }`). Each concern test file mocks only the 2–4 per-concept hook files its concern consumes and asserts through the concern's interface: guards (empty selection → mutation not called), exact payloads, selection resets on success and preservation on failure, toggle branches (current row present → remove mutation with its id), the Labels two-step sequencing, and toast strings. This establishes the missing pattern once, in one util.

❓ **Q12 — Why not test through `createKbTestClient` directly, the way concept modules do?**
➡️ **The hooks layer hardwires `kbClient` at module scope** (`const labelsModule = createLabelsModule(kbClient)`), so a UI module cannot receive the in-memory adapter without either module-mocking or making the client injectable through the hooks layer. Client injection through hooks is the card-2 mechanism (arity, cache-write support) — plan-deferred, out of scope. `vi.mock` of per-concept hook files is the pragmatic seam today; the residual is recorded in §8.

❓ **Q13 — What about the shell and the surfaces themselves?**
➡️ **One smoke test file for `IssueDetailContent`, both modes.** All per-concept hook modules stubbed via the util; asserts the toolbar, form sections, advanced panel, and feed render in `expanded` and `pane` (`hideToolbar`), and that the visit effect fires. Per-surface tests are deliberately not added: surfaces become thin maps from concern records to JSX, and their wiring is covered by the smoke test — no gold-plating.

❓ **Q14 — Do `IssuePropertiesSidebar` and `IssueConnectionsSection` survive?**
➡️ **As thin compositions, same paths, interfaces collapsed.** Their filenames and `<details>` placement stay (only `IssueDetailContent` imports them); their internals are rewritten to instantiate the concern modules they render. The sidebar's interface drops from 62 props to `{issue, organisationId}`; connections from 26 to the same two. During the phased migration their interfaces shrink per phase; typecheck keeps every step honest.

❓ **Q15 — Does issue-detail code keep importing hooks from the barrel (`hooks/queries/issues`)?**
➡️ **No — per-concept hook files directly.** The barrel is `export *` ×16 plus the `issueKeys` re-export; `vi.mock` of it kills every concept at once, while `vi.mock('…/issues/labelLinks')` isolates one concern's seam. All imports inside `components/issues/**` switch to the per-concept files; the barrel stays for the rest of the app.

❓ **Q16 — Which order do the concerns migrate in?**
➡️ **Atoms first, then pilot the link-list factory with the least-entangled concept, then expand by surface, draft last-but-one, feed last.** Cycles first (two surfaces: sidebar group + Projects-section badges; no toolbar/main-flow presence), then Modules, Assignees, Mentions (Assignees introduces the multi-surface case), then Labels (the two-step), then the toggles and reactions (toolbar + sidebar + `ReactionBar`), then Attachments (two surfaces), then Blockers/Relations/Links (connections + dependencies row), then Draft + toolbar extraction, then Comments + the activity feed. Each phase lands green and shrinks the shell.

❓ **Q17 — What is preserved byte-identically?**
➡️ **Everything a user or the wire can observe.** Toast strings copied verbatim (including reaction toggles' *absence* of success toasts); payload shapes (guards identical, reset-on-success-only identical); DOM structure and classNames (no visual change, per the repo's layout rules nothing touches shared shells); one transient divergence is accepted and pinned: today a concept's pickers share one `useState`, so the assignee select in the form and in the sidebar display the same pending selection — under self-serve each surface owns its picker state and that cross-surface sync disappears, while committed behaviour is unchanged; the RichTextEditor contracts (uncontrolled: description editor takes `value={issue.description_json}` from the row while the draft state collects changes — init once, no round-trip; comment editor reset by key-bump); `markComplete`'s guard (no completed State configured → error toast, no mutation) and its `setStateId` sync; the no-op buttons (toolbar "Add assignee" plus at :776, Share, More) stay no-ops; the due-date row's immediate mutate (it stays in the shell as the one exempted direct `useUpdateIssue` binding; single-line immediate writes are exempt from the concern rule — a concern module for one `mutate` call would be a pass-through); `mode`/`hideToolbar`/`key` contracts unchanged, so neither caller file changes.

❓ **Q18 — What happens to `CreateIssueDialog`?**
➡️ **Final-phase adoption only:** import the canonical `issuePriorityOptions`, use `richTextToPayload` for its description payload. Its own state machine and draft flow are untouched (out of scope).

## 3. Target design

### 3.1 The concern module, worked: Cycles (`issue-detail/concerns/`)

The generic link-list machinery, one implementation, four records:

```ts
// src/apps/kb/src/components/issues/issue-detail/concerns/linkListConcern.ts
import { useState } from 'react'
import type { Issue } from '../../../../types'
import { runIssueCommand } from '../commands'

export interface LinkListConfig<
  Item, Option, AddInput, RemoveInput,
> {
  useItems: (organisationId: string, issueId: string) => { data: Item[] | undefined }
  useOptions: (organisationId: string, projectId: string) => { data: Option[] | undefined }
  useAdd: () => { mutateAsync: (input: AddInput) => Promise<unknown>; isPending: boolean }
  useRemove: () => { mutateAsync: (input: RemoveInput) => Promise<unknown>; isPending: boolean }
  linkedId: (item: Item) => string | null      // e.g. (link) => link.cycle_id
  optionId: (option: Option) => string
  itemLabel: (item: Item) => string            // e.g. (link) => link.cycle?.name ?? 'Unknown cycle'
  optionLabel: (option: Option) => string
  buildAddInput: (issue: Issue, organisationId: string, id: string) => AddInput
  buildRemoveInput: (issue: Issue, organisationId: string, itemId: string) => RemoveInput
  nouns: { added: string; removed: string; addFailed: string; removeFailed: string }
}

export const useLinkListConcern = <Item, Option, AddInput, RemoveInput>(
  issue: Issue,
  organisationId: string,
  config: LinkListConfig<Item, Option, AddInput, RemoveInput>,
) => {
  const items = config.useItems(organisationId, issue.id).data ?? []
  const options = config.useOptions(organisationId, issue.project_id).data ?? []
  const add = config.useAdd()
  const remove = config.useRemove()
  const [selectedId, setSelectedId] = useState('')
  const linkedIds = new Set(items.map(config.linkedId).filter((id): id is string => Boolean(id)))
  const available = options.filter((option) => !linkedIds.has(config.optionId(option)))

  const addSelected = async () => {
    if (!selectedId) return
    const ok = await runIssueCommand(
      add.mutateAsync(config.buildAddInput(issue, organisationId, selectedId)),
      { success: config.nouns.added, error: config.nouns.addFailed },
    )
    if (ok) setSelectedId('')
  }
  const removeItem = (itemId: string) =>
    runIssueCommand(
      remove.mutateAsync(config.buildRemoveInput(issue, organisationId, itemId)),
      { success: config.nouns.removed, error: config.nouns.removeFailed },
    )

  return { items, available, selectedId, setSelectedId, addSelected, removeItem, addPending: add.isPending, removePending: remove.isPending }
}
```

And the record — data, not code:

```ts
// issue-detail/concerns/cycleLinksConcern.ts
export const useCycleLinksConcern = (issue: Issue, organisationId: string) =>
  useLinkListConcern(issue, organisationId, {
    useItems: useIssueCycleLinks,
    useOptions: useCycles,
    useAdd: useAddIssueCycleLink,
    useRemove: useRemoveIssueCycleLink,
    linkedId: (link) => link.cycle_id,
    optionId: (cycle) => cycle.id,
    itemLabel: (link) => link.cycle?.name ?? 'Unknown cycle',
    optionLabel: (cycle) => cycle.name,
    buildAddInput: (issue, organisationId, cycleId) =>
      ({ organisationId, projectId: issue.project_id, issueId: issue.id, cycleId }),
    buildRemoveInput: (issue, organisationId, linkId) => ({ organisationId, linkId }),
    nouns: { added: 'Cycle added', removed: 'Cycle removed', addFailed: 'Failed to add cycle', removeFailed: 'Failed to remove cycle' },
  })
```

Every payload equals today's `handleAddCycle`/`handleRemoveCycle` byte-for-byte. The sidebar group becomes a 15-line composition reading this record; the shell's `selectedCycleId`, `handleAddCycle`, `handleRemoveCycle`, and the `availableCycles` plumbing are deleted. Modules, Assignees, Mentions follow as three more records; Assignees' record uses `useIssueAssignees` with `linkedId: (a) => a.profile_id` and options from `useOrganisationMemberProfiles` — whose second parameter is `enabled`, not a project id, so the Assignees and Mentions records wrap it (`useOptions: (organisationId) => useOrganisationMemberProfiles(organisationId)`) — and the record is instantiated by three surfaces (toolbar avatar, inline row, sidebar group).

### 3.2 The draft concern (`issue-detail/draft.tsx`)

```tsx
const IssueDraftContext = createContext<IssueDraft | null>(null)

export const IssueDraftProvider = ({ issue, organisationId, children }: {...}) => {
  const [title, setTitle] = useState(issue.title)                    // init once per mount;
  const [priority, setPriority] = useState<IssuePriority>(issue.priority)  // remount (key={issue.id})
  const [stateId, setStateId] = useState(issue.state_id ?? '')       // remains the reset mechanism
  const [teamId, setTeamId] = useState(issue.team_id ?? '')
  const [estimatePointId, setEstimatePointId] = useState(issue.estimate_point_id ?? '')
  const [description, setDescription] = useState<RichTextEditorValue>({
    json: issue.description_json, html: issue.description_html ?? '', text: issue.description_text ?? '',
  })
  const { data: states = [] } = useIssueStates(organisationId, issue.project_id)
  const updateIssue = useUpdateIssue()
  const completedState = states.find((state) => state.group_key === 'completed') ?? null
  const isComplete = isIssueComplete(issue) || Boolean(
    stateId && states.find((state) => state.id === stateId)?.group_key === 'completed')

  const save = () => {
    if (!title.trim()) return
    return runIssueCommand(
      updateIssue.mutateAsync({
        id: issue.id, organisation_id: organisationId, title, priority,
        state_id: stateId || null, team_id: teamId || null, estimate_point_id: estimatePointId || null,
        ...richTextToPayload(description),
      }),
      { success: 'Issue updated', error: 'Failed to update issue' },
    )
  }
  const markComplete = async () => {
    if (!completedState) { toast.error('No completed state is configured for this project'); return }
    const ok = await runIssueCommand(
      updateIssue.mutateAsync({ id: issue.id, organisation_id: organisationId, state_id: completedState.id }),
      { success: 'Task marked complete', error: 'Failed to mark task complete' },
    )
    if (ok) setStateId(completedState.id)
  }
  const value = { title, setTitle, priority, setPriority, stateId, setStateId, teamId, setTeamId,
    estimatePointId, setEstimatePointId, setDescription, states, save, markComplete, isComplete,
    savePending: updateIssue.isPending, completePending: updateIssue.isPending }
  return <IssueDraftContext.Provider value={value}>{children}</IssueDraftContext.Provider>
}
export const useIssueDraft = () => { const ctx = useContext(IssueDraftContext); if (!ctx) throw new Error(...); return ctx }
```

Consumers: the Title input, the Status row (State + Priority selects), the Team and Estimate selects in the advanced panel, the Description editor (`value={issue.description_json}` from the row, `onChange={setDescription}` — today's asymmetric control preserved), the "Save changes" button, and the toolbar's Mark-complete button.

### 3.3 The command helper (`issue-detail/commands.ts`)

```ts
import { toast } from 'sonner'

export async function runIssueCommand(
  task: Promise<unknown>,
  messages: { success?: string; error: string },
): Promise<boolean> {
  try {
    await task
    if (messages.success) toast.success(messages.success)
    return true
  } catch (error) {
    toast.error(error instanceof Error ? error.message : messages.error)
    return false
  }
}
```

Optional `success` exists because today's reaction toggles toast only on failure (:577, :602) — the plan pins that absence. Every guarded command in every concern goes through this helper; the 27 copies of the try/catch die.

### 3.4 The toggle concerns (`issue-detail/concerns/`)

Four explicit hooks, ~25 lines each (the reactions concern exports two — issue and comment — from one module). Shape (Votes, representative):

```ts
export const useVotesConcern = (issue: Issue, organisationId: string, profileId: string | null) => {
  const { data: votes = [] } = useIssueVotes(organisationId, issue.id)
  const voteForIssue = useVoteForIssue()
  const removeIssueVote = useRemoveIssueVote()
  const currentVote = votes.find((vote) => vote.profile_id === profileId)
  const toggle = () => {
    if (!profileId) return
    if (currentVote) {
      return runIssueCommand(
        removeIssueVote.mutateAsync({ organisationId, issueId: issue.id, voteId: currentVote.id }),
        { success: 'Vote removed', error: 'Failed to update vote' })
    }
    return runIssueCommand(
      voteForIssue.mutateAsync({ organisationId, projectId: issue.project_id, issueId: issue.id, profileId }),
      { success: 'Vote added', error: 'Failed to update vote' })
  }
  return { votes, currentVote, toggle, pending: voteForIssue.isPending || removeIssueVote.isPending }
}
```

Subscription (Watch button + subscribers list), Favorites (Star button; `currentFavorite` via the `name === 'issue' && issue_id === issue.id` rule, pinned by test; add payload spreads `buildIssuePersonalMeta(issue, formatIssueKey(issue))`), Issue Reactions (`toggle(name, existingReactionId)`), Comment Reactions (`toggle(commentId, name, existingReactionId)`; feeds `commentReactions.filter((r) => r.comment_id === item.id)` today's per-comment filtering moves here as `forComment(commentId)`).

### 3.5 The remaining concerns

- **Labels** (`labelsConcern.ts`): composes the link-list record for Label links + `newLabelName`/`newLabelColor` + the two-step `createAndLink`: guard `newLabelName.trim()` → `createLabel.mutateAsync(...)` → `addLabelLink.mutateAsync({..., labelId: created.id})` → reset name only (today's :628–644 semantics, including the single 'Failed to create label' error message for both steps — pinned as-is; splitting the message is a behaviour change, out of scope).
- **Attachments** (`attachmentsConcern.ts`): `selectedFile` + `fileInputKey` state, file-select handler, `uploadSelected` (guard, mutate, reset both, toast), `remove(attachmentId, storagePath)`. Two surfaces (main section, sidebar group) instantiate it.
- **Blockers** (`blockersConcern.ts`): self-serves `useIssueBlockers` + `useIssues(organisationId, { project_id })` (for `availableBlockerIssues`: project issues minus self minus already-linked — today's `issueDetailDerived.ts:80` derivation), `selectedBlockerIssueId` state, add/remove.
- **Relations** (`relationsConcern.ts`): as Blockers plus `relationType` state (available list depends on it — today's `issueDetailDerived.ts:81`).
- **External Links** (`linksConcern.ts`): `linkTitle`/`linkUrl`/`linkType` state, add (guard `linkUrl.trim()`, reset all three, toast), remove.
- **Comments** (`commentsConcern.ts`): `comment`/`commentEditorKey` state, submit (guard `comment?.text.trim()`, payload via `richTextToPayload`, reset comment + key-bump, toast), plus comments data; the activity feed composes it with `useIssueActivities` and the comment-reactions concern.

### 3.6 The shell after (`IssueDetailContent.tsx`, target ≈ 300 lines)

```tsx
export const IssueDetailContent = ({ issue, organisationId, mode = 'expanded', onClose, onExpand, backHref, hideToolbar = false }) => {
  const { user } = useAuth()
  const profileId = user?.id ?? null
  useRecordIssueVisit(issue, organisationId, profileId)   // tiny local hook; uses buildIssuePersonalMeta
  return (
    <IssueDraftProvider issue={issue} organisationId={organisationId}>
      <div className={/* mode wrapper, byte-identical */}>
        {hideToolbar ? null : <IssueDetailToolbar issue={issue} organisationId={organisationId} mode={mode} backHref={backHref} onClose={onClose} onExpand={onExpand} />}
        <div className="min-h-0 flex-1 overflow-y-auto">
          {/* form: Title (draft), AssigneesRow, DueDateRow, StatusRow (draft), DependenciesRow */}
          {/* ProjectsSection, Description (draft), ReactionBar (reactions concern) + Save (draft) */}
          {/* Subtasks placeholder (verbatim), AttachmentsSection */}
          {/* <details> advanced: IssuePropertiesSidebar / IssueConnectionsSection, now {issue, organisationId} */}
        </div>
        <IssueActivityFeed issue={issue} organisationId={organisationId} profileId={profileId} />
      </div>
    </IssueDraftProvider>
  )
}
```

One `useState` survives in the shell? None: the activity tab moves into the feed. The shell keeps only layout, section order, the visit effect, and the due-date row's exempted single-line immediate write (Q17) — the one concept hook the shell still binds directly, `useUpdateIssue`, for `{ id, organisation_id, target_date }`. `IssueDetailToolbar` (~120 lines) self-serves: draft (`markComplete`, `isComplete`, `completePending`), Votes and Favorites concerns, Assignees concern (primary avatar), the clipboard copy, and the mode buttons.

### 3.7 The recipe, repeated per concern

1. Write the concern module (`concerns/<x>Concern.ts`) importing per-concept hook files directly (never the barrel); commands via `runIssueCommand`; toasts copied verbatim from today's handlers.
2. Rewrite the surface(s) that render the concept to instantiate the concern and drop the threaded props.
3. Delete the corresponding `useState` fields and handlers from the shell and the props from `IssuePropertiesSidebar`/`IssueConnectionsSection` interfaces (transitional shrink; typecheck proves each step).
4. Add the concern test (`__tests__/<x>Concern.test.tsx`): mock only the per-concept hook files this concern consumes; assert guards, payloads, resets, branches, toasts.
5. Gate: `pnpm --dir src/apps/kb test && pnpm --dir src/apps/kb typecheck && pnpm --dir src/apps/kb lint`.

## 4. Files and expected edits

| File | Change |
|---|---|
| `components/issues/issue-detail/IssueDetailContent.tsx` | Rewritten to §3.6: ~1172 → ~300 lines; binds only `useAuth`, the visit hook, and the due-date row's exempted `useUpdateIssue` (Q17); no other concept hooks, zero command handlers. |
| `components/issues/IssuePropertiesSidebar.tsx` | Rewritten as thin composition of concern modules; 440 → ~150 lines; interface 62 props → `{issue, organisationId}`; `SidebarLinkGroup` stays (presentational). |
| `components/issues/IssueConnectionsSection.tsx` | Rewritten as thin composition of Blockers/Relations/Links concerns; 205 → ~80 lines; interface 26 props → `{issue, organisationId}`. |
| `components/issues/issue-detail/concerns/` (**new**) | `linkListConcern.ts` (factory), `cycleLinksConcern.ts`, `moduleLinksConcern.ts`, `assigneesConcern.ts`, `mentionsConcern.ts`, `labelsConcern.ts`, `subscriptionConcern.ts`, `votesConcern.ts`, `favoritesConcern.ts`, `reactionsConcern.ts` (issue + comment), `attachmentsConcern.ts`, `blockersConcern.ts`, `relationsConcern.ts`, `linksConcern.ts`, `commentsConcern.ts`. |
| `components/issues/issue-detail/draft.tsx`, `commands.ts`, `personalMeta.ts` (**new**) | Draft provider (§3.2), `runIssueCommand` (§3.3), personal-meta builder (§10) — at the `issue-detail/` level, not under `concerns/`, matching §3.1's `../commands` import and the §10 paths. |
| `components/issues/issue-detail/IssueDetailToolbar.tsx` (**new**) | Extracted toolbar per §3.6; self-serves draft/votes/favorites/assignees; mode buttons byte-identical. |
| `components/issues/issue-detail/IssueActivityFeed.tsx` (**new**) | Extracted feed: tabs state, comments + activities render, composer (comments concern), per-comment ReactionBar. |
| `components/editor/richTextPayload.ts` (**new**) + test | `richTextToPayload`; adopted by draft save, comments submit, `CreateIssueDialog` (final phase). |
| `lib/issueCompletion.ts` (**new**) + test | `isIssueComplete` base predicate (candidate 2 adopts this home later). |
| `components/issues/issue-detail/issueDetailDerived.ts` + `__tests__/issueDetailDerived.test.ts` | **Deleted** in the final phase: derivations distributed into their concerns (Q5); contracts re-pinned by concern tests (`currentFavorite` rule explicitly). |
| `components/issues/issue-detail/__tests__/` (new files in the existing directory) | `issueDetailTestUtils.tsx` (QueryClient wrapper + hook stub factories), one test file per concern, `IssueDetailContent.test.tsx` smoke (both modes). |
| `components/issues/CreateIssueDialog.tsx` | Phase 0: hook imports switch from the barrel to the per-concept files (mechanical, same as every `components/issues/**` file). Final phase: import the canonical `issuePriorityOptions`; use `richTextToPayload` at both rich-text sites (:86, :109). Nothing else. |
| `CONTEXT.md` | Adds **Issue concern module** (landed with this plan); dangling `plan.md` references from the completed seam migration re-pointed at git history. |

**Untouched:** `api/**` (all concept modules, `client.ts`, `runtime.ts`, `kbKeys` modules, `createKbTestClient`), `hooks/queries/**` (all per-concept hook files, `bindings.ts`, barrels), `types/index.ts`, both callers (`IssueDetailPage.tsx`, `ProjectIssueListTable.tsx` — the pane's props and `key` contract are unchanged), `RichTextEditor.tsx`, all DB migrations/RPCs/pgTAP, Playwright fixtures, `src/packages/ui`, every other app.

## 5. Implementation sequence

Each phase ends green: `pnpm --dir src/apps/kb test && pnpm --dir src/apps/kb typecheck && pnpm --dir src/apps/kb lint`.

**Phase 0 — atoms.** `commands.ts` (+test), `richTextPayload.ts` (+test), `personalMeta.ts` (+test), `lib/issueCompletion.ts` (+test), `__tests__/issueDetailTestUtils.tsx`. No surface changes yet. Switch `components/issues/**` imports off the hooks barrel onto per-concept files (typecheck-verified; enables per-concept `vi.mock`).

**Phase 1 — pilot: Cycles.** `linkListConcern.ts` + `cycleLinksConcern.ts` per §3.1; sidebar Cycles group + Projects-section badges rewire; shell drops cycle state/handlers/plumbing; first concern test lands. Review the diff against §3.1 before batching.

**Phase 2 — the other link-lists.** Modules, Assignees, Mentions records; sidebar groups + AssigneesRow + toolbar avatar rewire. One commit per record.

**Phase 3 — Labels.** Link-list composition + two-step create; sidebar Labels group rewire; sequencing test (create-then-link, link-failure message pinned).

**Phase 4 — toggles and reactions.** Subscription, Votes, Favorites (+personalMeta adoption in the visit effect), Issue Reactions, Comment Reactions; toolbar vote/favorite, sidebar watch/vote, both `ReactionBar`s rewire.

**Phase 5 — Attachments.** Concern + main section + sidebar group rewire.

**Phase 6 — connections trio.** Blockers, Relations, Links concerns; `IssueConnectionsSection` rewrite; inline Dependencies row rewire.

**Phase 7 — Draft + toolbar.** `draft.tsx` context, `save`/`markComplete`, `IssueDetailToolbar` extraction; Title/Status/Team/Estimate/Description/Save surfaces rewire. The draft's six `useState` fields leave the shell.

**Phase 8 — Comments + feed.** `commentsConcern.ts`, `IssueActivityFeed` extraction (composer + tabs move); the last `useState` fields (comment, commentEditorKey, activityTab) leave the shell.

**Phase 9 — finish.** Delete `issueDetailDerived.ts` + its test (contract coverage now in concern tests); `CreateIssueDialog` adoption; shell smoke tests (expanded + pane + hideToolbar); `CONTEXT.md` already carries the term.

**Final verification, narrow to broad:** full kb Vitest; typecheck; lint; then the regression run when local prerequisites allow: `pnpm --dir src exec playwright test --config=tests/tests/playwright.config.ts --project=kb-chromium`. No DOM, payload, key, or wire request changed, so Playwright is regression only. No DB or adapter change, so `db:test` is unaffected.

## 6. Test cases and observable contracts

**Node tests (the `projectIssueListLogic`/`boardDragUtils` rhythm):**
- `commands.ts`: success toasts when given, absent when `success` is undefined (reactions pin), `Error.message` propagated, fallback string otherwise, `false` on failure, `true` on success.
- `richTextToPayload`: maps `{json, html, text}` → `{description_json, description_html, description_text}`, and a `null` value to all-`null` fields (the contract four call sites relied on by convention: Draft.save, Comments.submit, and `CreateIssueDialog`'s create and save-draft `?? null` sites).
- `personalMeta`: output equals today's favorite payload fields and today's visit payload fields for the same issue — the parity test the two copies never had.
- `isIssueComplete`: `completed_at` set; `group_key === 'completed'`; neither; and draft-variant composition (`isIssueComplete(issue) || draftStateComplete`) reproduces today's :278 truth table.

**Concern tests (jsdom, per-concept hook files mocked via the util):**
- *Guards:* `addSelected` with empty selection calls no mutation; `save` with blank title calls no mutation; `toggle` with null `profileId` calls no mutation; `markComplete` with no completed State toasts 'No completed state is configured for this project' and calls no mutation; `uploadSelected` with no selected file calls no mutation; link add with blank URL, label create with blank name, and comment submit with blank text each call no mutation.
- *Payloads:* each `mutateAsync` receives today's exact object (cycle/module/assignee/mention add-remove, blocker, relation, link, label-link, two-step label, subscription/vote/favorite add/remove, reaction add/remove, comment, upload, remove-attachment, save's full `IssueUpdateInput`, markComplete's `{ id, organisation_id, state_id }`).
- *Resets:* selection cleared on success, retained on failure; two-step resets `newLabelName` on success only; comment resets value and bumps the editor key on success only.
- *Branches:* current subscriber/vote/favorite present → remove mutation with the row's id; absent → add mutation; reaction with `existingReactionId` → remove; without → add.
- *Available derivation:* linked items filtered from options; blocker/relation lists exclude self and already-linked; relation list respects `relationType`; `currentFavorite` matches `name === 'issue' && issue_id === issue.id` (the moved `issueDetailDerived` contract), with the negatives pinned — favorites of another kind or another issue must not match.

**Shell smoke tests:** both modes render toolbar/form/advanced/feed; `hideToolbar` suppresses the toolbar; pane mode keeps `mode="pane"` classes; visit effect fires once per mount.

**Existing green stays green:** every test outside `issueDetailDerived.test.ts` (which is replaced by the concern tests in phase 9).

## 7. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Behaviour drift in toasts, payloads, or guards during the move | Byte-identical rule (Q17): strings copied verbatim, including reaction toggles' absent success toasts and the toolbar's no-op buttons; every payload asserted per concern test (§6). |
| Draft state resets wrongly on cache updates (it must init once per mount) | No reset effects: initialisers only, same as today's `useState`; the `key={issue.id}` remount at both callers stays the documented reset mechanism; smoke test covers remount. |
| RichTextEditor's uncontrolled contract broken (description takes the row's value while collecting local state) | Reproduced verbatim in the draft concern (§3.2) with a comment; composer key-bump owned by the comments concern and pinned by its test. |
| Two surfaces instantiating the same concern double-fetch or double-invalidate | Identical query keys dedupe to one cache entry; invalidation is idempotent refetch — react-query's contract; noted, accepted, exercised by the Assignees three-surface pilot. |
| `vi.mock` of per-concept hook files goes stale as hook signatures evolve | The util's stub factories are typed against the hook files' exports, so signature drift fails typecheck; per-concern tests mock only the files their concern imports (barrel ban, Q15). |
| Transitional phases leave the surface half-plumbed | Interfaces shrink monotonically per phase; each phase's gate includes the full existing suite; the plan's phase order is sized so no phase rewires more than one concern across more than three surfaces. |
| `issueDetailDerived` deletion loses tested coverage | Its contracts are enumerated and re-pinned (§6: available filtering, the `currentFavorite` rule) before the module and its test are deleted in phase 9 — coverage moves, it does not drop. |
| Visual regressions | No className or DOM-structure changes; Playwright kb project runs as regression at the end; nothing touches the shared shells (`AGENTS.md` layout rules unaffected). |

## 8. Out of scope

- The hooks layer in any way: `bindQuery`/`bindMutation` arity, cache-write support, client injection (card 2's residual — the reason concern tests use `vi.mock` today, Q12).
- The Issue view-shaping module (candidate 2): `isIssueComplete` lands here as a shared predicate, but absorbing the five completion-rule copies across the project Board (`ProjectDetailPage.tsx:607`, with its negated twin at `:602`), the List filter (`projectIssueListLogic.ts:298`), the Tasks dashboard (`GlobalTasksPage.tsx:237`), the project Overview (`ProjectDetailPage.tsx:335`), and analytics (`analytics.ts:117`) — plus their name-heuristic cousins (`isProjectIssueComplete` in `projectIssueListLogic.ts:227`, `isIssueDone` in `CyclesView.tsx:55`) — is its own plan.
- Settings vertical (candidate 4), CreateIssueDialog beyond the two helper adoptions, any DB/wire/api change, any visual or UX change, the Subtasks placeholder (stays static), other apps, `src/packages/ui`.

## 9. Definition of done

1. `IssueDetailContent.tsx` binds only `useAuth`, the visit hook, and the due-date row's exempted `useUpdateIssue` (Q17), and defines zero command handlers; it composes the draft provider, toolbar, sections, and feed (§3.6).
2. Every concept with commands on the detail surface is served by a concern module — the fourteen concept concerns under `issue-detail/concerns/` plus the draft at `issue-detail/draft.tsx` (§3.2) — each tested through its interface; the four link-list concerns are records over the one factory.
3. `IssuePropertiesSidebar` and `IssueConnectionsSection` take only `{issue, organisationId}`; no data or callback for a concept is threaded through a parent anywhere in `components/issues/**`.
4. `runIssueCommand` is the only try/catch/toast body in the detail surface; grep for `toast.error(error instanceof Error` under `components/issues/issue-detail/**` finds one hit, `commands.ts` (`CreateIssueDialog` keeps its two, outside the detail surface, per Q18).
5. `richTextToPayload`, `buildIssuePersonalMeta`, and `isIssueComplete` each have exactly one definition, one test file, and no remaining hand-rolled copies in the detail surface or `CreateIssueDialog`.
6. `issueDetailDerived.ts` and its test are deleted, with their contracts re-pinned in concern tests.
7. Toasts, payloads, guards, DOM, and both callers' contracts are byte-identical, Q17's single pinned picker-state exception aside; the kb Playwright project passes when local prerequisites are available.
8. `CONTEXT.md` defines **Issue concern module**; every pre-existing test outside the deleted derived test stays green; `pnpm --dir src/apps/kb test`, `typecheck`, and `lint` pass.