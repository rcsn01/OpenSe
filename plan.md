# Implementation plan — One seam for every Open-KB concept

**Status:** Ready to implement; the design tree below is fully resolved (every clarification question answered with its recommended answer).
**Scope:** Candidate 1 from the 2026-09-28 architecture review: all twelve non-Issue api modules and their eleven hook files migrate onto the `KbClient` seam, and the seam is hardened to carry them (count/head, upsert conflict targets, nulls ordering, Edge Functions, RPC seeding). This subsumes the migration the 2025-09-28 review queued as "candidate 2" (workflows.ts onto the seam).
**Domain language:** Issue, Project, Team, Cycle, Module, Workflow Rule, Draft, Organisation, Member profile are defined in `CONTEXT.md`. This plan widens two concepts `CONTEXT.md` already names — the **Issue store**'s seam — and adds two terms: **Concept module** and **KbClient port** (added to `CONTEXT.md`, see §4).

## 1. Current state and friction

The seam exists and is proven: `src/apps/kb/src/api/issues/client.ts` says at line 1, "concept modules import this, never supabaseClient." The Issue store's seventeen concept modules obey. Nobody else does. Twelve sibling api modules import `db` / `supabase` from `../supabaseClient` directly:

| Module | Lines | Exports | kb tables touched | Copies of shared policy | Tests |
|---|---|---|---|---|---|
| `api/settings.ts` | 608 | 26 | feature_flags, app_permissions, roles, role_permissions, api_tokens, webhooks, webhook_logs, organisation_integrations, github_repositories, github_repository_syncs, github_comment_syncs, slack_project_syncs | `normalizeSingle` :57 | none |
| `api/planning.ts` | 445 | 13 | cycles, modules, estimate_points, cycle_issues, module_issues (+ projects and estimates embeds) | `normalizeSingle` :119 | none |
| `api/projects.ts` | 322 | 14 | projects, project_members, project_tabs (+ issues/cycles/modules head-counts) | `normalizeSingle` :62 | none (keys only) |
| `api/teams.ts` | 181 | 9 | teams, team_members (+ profiles embed) | `normalizeSingle` :31 | pure helper only |
| `api/personal.ts` | 185 | 5 | user_favorites, user_recent_visits | — | none |
| `api/analytics.ts` | 178 | 1 | projects, cycles, modules, intake_issues (+ issues query embedding project/state) | `normalizeSingle` :16 | none |
| `api/drafts.ts` | 167 | 6 | draft_issues (+ publishes through the Issue store) | — | none |
| `api/deployBoards.ts` | 158 | 7 | project_deploy_boards | — | none |
| `api/workflows.ts` | 157 | 4 | workflow_rules, workflow_rule_actions (+ states embed) | `normalizeSingle` :39 | fetch path, via hand-rolled `vi.mock` |
| `api/notifications.ts` | 157 | 5 | notifications, user_notification_preferences | — | none |
| `api/organisations.ts` | 34 | 1 | organisation_members (public schema) + organisations, organisation_member_app_seats embeds | `normalizeSingle` :9 | none |
| `api/permissions.ts` | 13 | 1 | my_permissions (kb view) | — | none |

Specific friction, verified with line refs:

1. **The policies are restated per function.** `normalizeSingle` has seven module copies plus the canonical one (`api/issues/runtime.ts:69` — whose comment says of `organisations.ts`, "keeps its own until it migrates"); `if (error) throw error` is hand-rolled 87 times across the twelve modules (canonical: `unwrap`, runtime.ts:61); `.is('deleted_at', null)` is re-typed 40 times (canonical: `liveRows`); `.eq('organisation_id', …)` appears in every module but `organisations.ts`, which scopes by `user_id` (canonical: `scoped`). Ten of twelve modules have zero tests, and the in-memory adapter that would test them cannot be pointed at any of these modules.
2. **Soft-delete payloads are scattered and undocumented.** Five conventions coexist: `deleted_at` only (project_members :227, project_tabs :322, cycle_issues :340, module_issues :440, teams :119, team_members :176, project_deploy_boards :121); `{deleted_at, status: 'deleted'}` (user_favorites :146, draft_issues :135); `{deleted_at, status: 'disabled'}` (webhooks :264, github_repositories :376, slack_project_syncs :571); hard delete (role_permissions :135); RPC-owned (workflows). The Issue store's `softDelete` (runtime.ts:78) already carries a growing per-table conditional (`issue_labels` / `issue_assignees` write only `deleted_at`).
3. **Four wire features are missing from the port.** Count/head selects (`projects.ts:155–158`, `analytics.ts:46–55`), `upsert` with `onConflict` (`projects.ts:196–204`), `order` with `nullsFirst` (`planning.ts:136`, `personal.ts:113`, `drafts.ts:48`), and Edge Functions (`settings.ts:585`, `:601`; `deployBoards.ts:137`). Until they exist, the modules cannot cross.
4. **The hooks own their own invalidation policy.** Eleven hook files, 49 mutations, each hand-writing `useQueryClient` + `onSuccess` lists (all but the two OAuth mutations, which invalidate nothing). Sixteen raw key literals stand where factories should be. Prefix sweeps: `useRemoveTeamMember` invalidates `['open-kb','teams',org,'members']` (useTeams.ts:85), `useRemoveProjectMember` invalidates `['open-kb','projects',org,'members']` (useProjects.ts:102), `useCreateCycle`/`useCreateModule` use raw `['open-kb','cycles',org]`/`['open-kb','modules',org]` and `useRemoveIssueCycleLink`/`useRemoveIssueModuleLink` use raw `['open-kb','issue-cycles',org]`/`['open-kb','issue-modules',org]` (usePlanning.ts:93, :107, :131, :153), `useUpdateDraftIssue`/`useDeleteDraftIssue`/`usePublishDraftIssue` all invalidate raw `['open-kb','draft-issues',org]` (useDrafts.ts:53, :67, :80), `useMarkNotificationRead` invalidates raw `['open-kb','notifications',org]` (useNotifications.ts:37), and `useRemoveFavorite` invalidates raw `['open-kb','personal',org]` (usePersonal.ts:53). Hand-copied Issue-store shapes: `usePublishDraftIssue` writes `['open-kb','issues',org]` and `['open-kb','issues',org,'detail',id]` (useDrafts.ts:81, :83). Cross-domain: `useSetRolePermission` invalidates `['open-kb','permissions',org]`, a key owned by `usePermissions` (useSettings.ts:152). And `useAnalytics` (:6) and `usePermissions` (:6) have no key factory at all. Nothing tests any of it.
5. **Three files lie about their scope.** `api/issues/client.ts` and `api/issues/runtime.ts` are named "issues" but after this plan serve every concept; `hooks/queries/issues/bindings.ts` likewise.

What already works and must not regress: the port and both adapters (`client.ts`, `api/__tests__/kbTestClient.ts` — whose undeclared-embed-throws-loudly discipline is the model); the seventeen issue concept modules and their tests; `bindQuery`/`bindMutation` and their test; the `issueKeys` registry with its documented historical shapes (`api/issues/kbKeys.ts` — "consumers depend on these exact shapes"); `projectKeys` (`api/projects/kbKeys.ts`), already imported by the Issue concept itself (`concepts/issue.ts:9`) and by the planning/teams/drafts hooks; the Workflow action contract module and its pinned row-parser behavior (`fetchProjectWorkflowRules` rejects the whole project query when one action row is malformed).

## 2. Recommended decisions (applied)

The design tree, walked to completion with recommended answers adopted:

❓ **Q1 — What is the deepened module?**
➡️ Every api module becomes a **concept module** in exactly the shape the Issue store already uses: a factory `create<Concept>Module(client: KbClient)` returning `{ keys?, fetch, mutations, invalidates }` (subscribers and votes return `keys`; states does not — both are legitimate). The port becomes the only place Supabase is named. Twelve function bags over `db` become twelve factories over the seam, and every one of them becomes testable by passing `createKbTestClient(seed)`. Function bodies move close to unchanged; the depth comes from where the policy lives, not from rewriting logic.

❓ **Q2 — Where do the seam files live after this?**
➡️ The seam moves to app scope: `api/issues/client.ts` → `src/apps/kb/src/api/client.ts`, `api/issues/runtime.ts` → `src/apps/kb/src/api/runtime.ts`. Paths named "issues" would mis-scope a seam that serves every concept — this is precisely the AI-navigability friction the review exists to remove. All imports update in one mechanical pass; typecheck proves completeness; no re-export shims (a shim is a pass-through that fails the deletion test).

❓ **Q3 — Does the binding layer move too?**
➡️ Yes: `hooks/queries/issues/bindings.ts` → `hooks/queries/bindings.ts` (its test with it). Same reasoning; fifteen hook files import it (plus its own test), all typecheck-verified.

❓ **Q4 — How does `KbTable` grow?**
➡️ One union, extended by the 28 tables the twelve modules actually pass to `from()`: projects, project_members, project_tabs, cycles, modules, estimate_points, user_favorites, user_recent_visits, draft_issues, teams, team_members, feature_flags, app_permissions, roles, role_permissions, api_tokens, webhooks, webhook_logs, organisation_integrations, github_repositories, github_repository_syncs, github_comment_syncs, slack_project_syncs, project_deploy_boards, workflow_rules, workflow_rule_actions, intake_issues, and `my_permissions` (a kb-schema view — PostgREST serves views through the same `from()`, so it is a union member with a comment saying so). `organisations` and `organisation_member_app_seats` stay out of the union: the twelve modules only embed them, never `from()` them. The test adapter models embeds through its `RELATIONS` map, which already declares `organisation_members`' `organisation_member_app_seats` edge (and `profiles`/`organisation_members` are already routed through `PUBLIC_SCHEMA_TABLES`); the `organisation_members→organisations` edge joins `RELATIONS` in the phase that tests it (Q10). Table routing stays the adapter's only logic.

❓ **Q5 — How are the four wire gaps closed?**
➡️ Wire-faithful additions, no redesign: `select(columns, opts?: { count?: 'exact'; head?: boolean })` with `count?: number | null` added to `KbResult`; `upsert(values, opts?: { onConflict?: string })`; `order(column, { ascending?, nullsFirst? })`; and a `functions.invoke<T>(name, { body })` member on `KbClient`. Nothing speculative: each is used by at least one migrating module today.

❓ **Q6 — What happens to soft delete?**
➡️ One policy map replaces the scattered payloads: `SOFT_DELETE_STATUS: Partial<Record<KbTable, string | null>>` declares, per table, the status value written alongside `deleted_at` (`'deleted'` for the nine issue tables `softDelete` is called with today — issue_blockers, issue_subscribers, issue_mentions, issue_attachments, issue_votes, issue_links, issue_relations, issue_reactions, comment_reactions — plus user_favorites, draft_issues; `'disabled'` for webhooks, github_repositories, slack_project_syncs; null for every `deleted_at`-only table: issue_labels, issue_assignees, project_members, project_tabs, cycle_issues, module_issues, teams, team_members, project_deploy_boards). `softDelete` consults the map and **throws on a table it does not know** — a new soft-deleting table must be declared, not defaulted. Payloads stay byte-identical; the differences become documented data instead of silent drift. (Unifying them — e.g. making teams write `status:'deleted'` — is a product decision, out of scope; teams' `status` is a domain field, not a lifecycle column.) `deleteDraftIssue`'s `status:'published'` variant passes an explicit status override. Hard deletes (role_permissions) stay explicit `.delete()` calls.

❓ **Q7 — Where do query keys live, and what about raw literals?**
➡️ Per-domain key modules `src/apps/kb/src/api/<domain>/kbKeys.ts` — the pattern `api/projects/kbKeys.ts` already set. Every inline factory moves out of its hook file into its domain module; the two factory-less hooks (analytics, permissions) get factories with byte-identical arrays. **The byte-identical rule has teeth:** `useRemoveTeamMember` invalidates the prefix literal `['open-kb','teams',org,'members']`, which sweeps every per-team members query — the nearest factory, `teamKeys.members(org)`, produces `[…,'members','all']`, which does **not**. Where a sweep literal exists, the domain gains a named sweep factory (e.g. `teamKeys.membersRoot(org)`) whose array equals today's literal exactly. Cross-domain invalidation stays explicit and named (teams' update/delete invalidating `projectKeys.all` becomes an import, exactly as the Issue concept already does at `concepts/issue.ts:9`).

❓ **Q8 — Do the hooks adopt the binding layer?**
➡️ Mutations bind wholesale; queries bind only where both ids are real. All 49 mutations take one object input, so every one binds, including the two OAuth mutations (invalidates returns `[]`). `bindQuery` is stricter than key-factory assignability suggests: the bound hook is `(organisationId, id, enabled?)` and stays enabled only while both arguments are non-null — the shape `useIssueVotes` already has. The queries already called that way bind (useProject, useProjectMembers, useProjectTabs, useIssueCycleLinks, useIssueModuleLinks, useDraftIssues, useDraftIssue, useNotifications, useNotificationPreference, useFavorites, useRecentVisits, useProjectDeployBoards, useProjectWorkflowRules). The rest keep thin hand-written bodies that call `module.fetch` and source every key from the domain key module: one-argument queries (useTeams, useProjects, useProjectSummary, useAnalyticsSummary, useMyPermissions, and the settings lists — several of which take an `enabled` flag as their second parameter, not an id), optional-id queries with an 'all' variant (useTeamMembers, useCycles, useModules, useEstimatePoints, useCycleIssueLinks, useModuleIssueLinks), the `staleTime` queries (useMyPermissions, useAppPermissions), and the slug-keyed deploy-board reads — the same hybrid the Issue store itself uses (`issue.ts` hand-rolls its filtered list and its cache writes; `states.ts` hand-rolls its query because its `projectId` is optional). `bindQuery`/`bindMutation` are **not redesigned** in this slice.

❓ **Q9 — What about the mutations that write the cache?**
➡️ `setQueryData` stays in hook bodies (`useUpdateProject`'s detail write, `useSettings`' feature-flags write, `useDrafts`' update/publish writes), unchanged. Three of the four also invalidate through `module.invalidates`; the feature-flags write is its own refresh — it invalidates nothing today, so its `invalidates` returns `[]` — and the flagship Issue hooks do exactly this hybrid today. Widening `bindMutation` to carry cache writes is the residual of card 2, deliberately out of scope.

❓ **Q10 — What happens to the in-memory adapter?**
➡️ It grows in two waves. **Mechanisms up front** (phase 0): count/head resolution (`count` on the result, `head` skips projection), `onConflict` matching against the existing `uniqueIndexes` seed, `nullsFirst` with Postgres defaults (nulls last ascending, first descending — the current adapter sorts null as `''`, a fidelity gap this fixes and pins with tests), `functions.invoke` and `rpc` served from seeded handler maps that throw loudly on undeclared names (matching the undeclared-embed discipline; today `rpc` silently returns `{data:null}` — nothing in the Issue store calls it, verified). **Relation edges per migrating phase**: each concept phase declares the embed edges its tests need (team_members→profiles, project_members→profiles, cycles→projects, workflow_rule_actions→states, organisation_members→organisations, and so on) beside the tests that exercise them, so no edge is speculative.

❓ **Q11 — What is the test strategy?**
➡️ Replace, don't layer. Each migrated domain gets a concept test through its interface with `createKbTestClient`: fetch shaping (org scoping, live rows, ordering, embed projection, to-one normalization), mutations (payloads written, including the soft-delete map), and — new capability — **`invalidates` asserted as exact key arrays per mutation input**. Each key module gets a shape test (the `projectKeys.test.ts` pattern) pinning every array, sweeps included. `workflows.test.ts`'s hand-rolled `vi.mock('../../supabaseClient')` is deleted and replaced by seeded `rpc` handlers asserting call arguments. `teams.test.ts`'s mock (which exists only to make the module importable) dies with the import. Every existing green test must stay green — the issue concepts, the adapters, the contract parity, the key shapes.

❓ **Q12 — Which order do the twelve migrate in?**
➡️ Pilot one, then batches sized by risk. Teams first: it is small (181 lines), and it exercises everything hard — embed edges, the soft-delete map's `deleted_at`-only case, a cross-domain invalidation, a prefix-sweep literal, and a hook file that collapses from 88 lines to ~25. Then the small batch (personal, permissions, analytics, notifications, organisations, deployBoards), then drafts/planning/workflows (RPC seeding lands here), then projects (upsert + head counts + cache write), settings last — it is the largest, and migrating it as one concept module is the groundwork the settings-driver candidate (card 6) will later split.

❓ **Q13 — Do input signatures change? Where do production module instances come from?**
➡️ No signature changes: every `fetch`/`mutations` entry keeps today's input shape; call sites change mechanically from `fetchTeams(…)` to `teamsModule.fetch.all(…)`. Each hook file constructs its production instance, `const teamsModule = createTeamsModule(kbClient)` — the established pattern — and the one non-hook consumer (`OrganisationContext` → `fetchUserOpenKbOrganisations`) constructs its own. Pure helpers (`buildTeamSlug`, `buildTeamInsertPayload`, `buildProjectIdentifier`, `buildDeployBoardSlug`, `defaultProjectTabsForProject`) stay plain exports; they never touch the client. No global instances, no shims.

❓ **Q14 — Is this card 2 or card 6 in disguise?**
➡️ Card 2's substance retires here: keys owned by key modules, invalidation policy as tested concept factories, zero raw literals. What survives of card 2 is mechanism only — widening `bindQuery`/`bindMutation` arity and adding cache-write support so every hook can be a one-liner — deliberately deferred (Q8/Q9). Card 6 (per-domain settings modules) is untouched: settings migrates as **one** concept module, 26 exports and all, reshaped only to cross the seam.

## 3. Target design

### 3.1 The widened port (`src/apps/kb/src/api/client.ts`)

Moved from `api/issues/client.ts`, header comment updated to "The kb data layer's client seam." Additions only:

```ts
export interface KbResult<T> {
  data: T | null
  error: KbError | null
  count?: number | null                     // NEW — set by count:'exact' selects
}

export interface KbBuilder extends PromiseLike<KbResult<KbRow[]>> {
  select(columns: string, opts?: { count?: 'exact'; head?: boolean }): KbBuilder   // opts NEW
  order(column: string, options?: { ascending?: boolean; nullsFirst?: boolean }): KbBuilder  // nullsFirst NEW
  // … rest unchanged
}

export interface KbTableBuilder extends KbBuilder {
  upsert(values: KbRow | KbRow[], opts?: { onConflict?: string }): KbBuilder        // opts NEW
  // insert/update/delete unchanged
}

export interface KbFunctions {
  invoke<T = unknown>(name: string, args?: { body?: unknown }): Promise<{ data: T | null; error: KbError | null }>
}

export interface KbClient {
  from(table: KbTable): KbTableBuilder
  storage: { from(bucket: string): KbStorageBucket }
  currentUser(): Promise<string | null>
  rpc<T>(fn: string, args?: Record<string, unknown>): Promise<KbResult<T>>
  functions: KbFunctions                     // NEW
}
```

The `kbClient` adapter adds one line: `functions: { invoke: (name, args) => supabase.functions.invoke(name, args) }` (cast to the port shape, like every other member). `PUBLIC_SCHEMA_TABLES` is unchanged — `organisation_members` is already routed there, and no migrating module ever calls `from()` on a public-schema table it does not already cover.

### 3.2 The shared policies (`src/apps/kb/src/api/runtime.ts`)

Moved from `api/issues/runtime.ts`; the header comment becomes "Shared policies of the kb data layer — plus the Issue store's enrichment and journaling helpers." Everything else in the file is untouched except `softDelete`:

```ts
// The soft-delete payload policy: which status value each table writes alongside
// deleted_at. Byte-identical to what each module wrote before the migration —
// the differences are declared data, not drift. A table absent from this map
// cannot be soft-deleted through this policy; add it consciously.
const SOFT_DELETE_STATUS: Partial<Record<KbTable, string | null>> = {
  // Issue store soft-delete call sites (payloads pinned by the concept tests)
  issue_blockers: 'deleted', issue_subscribers: 'deleted', issue_mentions: 'deleted',
  issue_attachments: 'deleted', issue_votes: 'deleted', issue_links: 'deleted',
  issue_relations: 'deleted', issue_reactions: 'deleted', comment_reactions: 'deleted',
  issue_labels: null, issue_assignees: null,
  // Sibling concepts (payloads preserved from the migrated modules)
  user_favorites: 'deleted', draft_issues: 'deleted',
  webhooks: 'disabled', github_repositories: 'disabled', slack_project_syncs: 'disabled',
  // deleted_at-only tables are declared with null:
  cycle_issues: null, module_issues: null, project_members: null, project_tabs: null,
  teams: null, team_members: null, project_deploy_boards: null,
}

export const softDelete = async (
  client: KbClient, table: KbTable, organisationId: string, id: string,
  opts?: { statusOverride?: string },
): Promise<void> => {
  const status = opts?.statusOverride ?? SOFT_DELETE_STATUS[table]
  if (status === undefined) throw new Error(`kb runtime: no soft-delete policy declared for table "${table}"`)
  const payload: KbRow = status === null ? { deleted_at: new Date().toISOString() }
    : { deleted_at: new Date().toISOString(), status }
  const { error } = await client.from(table).update(payload).eq('organisation_id', organisationId).eq('id', id)
  if (error) throw error
}
```

(Verified against the call sites: `softDelete` is invoked today with exactly eleven tables — issue_blockers, issue_subscribers, issue_mentions, issue_assignees, issue_labels, issue_attachments, issue_votes, issue_links, issue_relations, issue_reactions, comment_reactions — and the concept tests pin every payload: assignees and labels write only `deleted_at`, the rest add `status:'deleted'`. No issue, issue_comment, or issue_activities soft delete exists anywhere in the store, so those tables stay out of the map — a future soft-deleting table throws until it is declared consciously.)

### 3.3 A concept module, worked: teams (`src/apps/kb/src/api/teams.ts`)

```ts
import type { OpenKbTeam, OpenKbTeamInput, … } from '../types'
import type { KbClient } from './client'
import { liveRows, normalizeSingle, scoped, softDelete, unwrap } from './runtime'
import { projectKeys } from './projects/kbKeys'
import { teamKeys } from './teams/kbKeys'

export const buildTeamSlug = (name: string) => …   // unchanged pure helper

export const createTeamsModule = (client: KbClient) => {
  const fetch = {
    all: async (organisationId: string): Promise<OpenKbTeam[]> => {
      const rows = await unwrap(liveRows(scoped(client.from('teams').select(TEAM_SELECT), organisationId))
        .order('name', { ascending: true }))
      return (rows ?? []) as OpenKbTeam[]
    },
    members: async (organisationId: string, teamId?: string | null) => { … },  // body unchanged, client instead of db
  }
  const mutations = {
    create: async (input: OpenKbTeamInput): Promise<OpenKbTeam> => { … },
    update: async (input: OpenKbTeamUpdateInput): Promise<OpenKbTeam> => { … },
    delete: (input: { organisationId: string; teamId: string }) =>
      softDelete(client, 'teams', input.organisationId, input.teamId),
    addMember: async (input: OpenKbTeamMemberInput): Promise<OpenKbTeamMember> => { … },
    removeMember: (input: OpenKbTeamMemberRemoveInput) =>
      softDelete(client, 'team_members', input.organisationId, input.memberId),
  }
  const invalidates = {
    create: (input: OpenKbTeamInput) => [teamKeys.all(input.organisation_id)],
    update: (input: OpenKbTeamUpdateInput) => [teamKeys.all(input.organisation_id), projectKeys.all(input.organisation_id)],
    delete: (input: { organisationId: string; teamId: string }) => [teamKeys.all(input.organisationId), projectKeys.all(input.organisationId)],
    addMember: (input: OpenKbTeamMemberInput) => [teamKeys.members(input.organisation_id, input.team_id), teamKeys.members(input.organisation_id)],
    removeMember: (input: OpenKbTeamMemberRemoveInput) => [teamKeys.membersRoot(input.organisationId)],  // the prefix sweep, preserved
  }
  return { fetch, mutations, invalidates }
}
```

Note on `softDelete`'s fit across the twelve modules: ten of the twelve soft-delete sites match `organisation_id` + `id` and go straight through the helper — teams, team_members, project_members, cycle_issues, module_issues, user_favorites, draft_issues, webhooks, github_repositories, slack_project_syncs (today's `removeTeamMember` matches `organisation_id` + `id` too, via `memberId`). Two keep explicit updates because their match is project-scoped: `removeProjectTab` routes through `updateProjectTab` (organisation + project + id, selects the row back and throws when nothing matched) and `deleteProjectDeployBoard` filters by organisation + project + id. The rule is: **the map owns the payload; the module owns the match.**

### 3.4 The key module (`src/apps/kb/src/api/teams/kbKeys.ts`)

```ts
// Moved from hooks/queries/useTeams.ts. Arrays are byte-identical to today's —
// consumers (react-query caches) depend on these exact shapes.
export const teamKeys = {
  all: (organisationId: string | null) => ['open-kb', 'teams', organisationId] as const,
  members: (organisationId: string | null, teamId?: string | null) =>
    ['open-kb', 'teams', organisationId, 'members', teamId ?? 'all'] as const,
  // The org-wide sweep prefix today's useRemoveTeamMember invalidates as a raw literal.
  membersRoot: (organisationId: string | null) =>
    ['open-kb', 'teams', organisationId, 'members'] as const,
}
```

### 3.5 The hook after (`src/apps/kb/src/hooks/queries/useTeams.ts`)

```ts
import { useQuery } from '@tanstack/react-query'
import { createTeamsModule } from '../../api/teams'
import { kbClient } from '../../api/client'
import { teamKeys } from '../../api/teams/kbKeys'
import { bindMutation } from '../bindings'

const teamsModule = createTeamsModule(kbClient)

export const useTeams = (organisationId: string | null) =>
  useQuery({
    queryKey: teamKeys.all(organisationId),
    queryFn: () => teamsModule.fetch.all(organisationId ?? ''),
    enabled: Boolean(organisationId),
  })

export const useTeamMembers = (organisationId: string | null, teamId?: string | null, enabled = true) =>
  useQuery({
    queryKey: teamKeys.members(organisationId, teamId),
    queryFn: () => teamsModule.fetch.members(organisationId ?? '', teamId),
    enabled: Boolean(enabled && organisationId),
  })

export const useCreateTeam = bindMutation(teamsModule, 'create')
export const useUpdateTeam = bindMutation(teamsModule, 'update')
export const useDeleteTeam = bindMutation(teamsModule, 'delete')
export const useAddTeamMember = bindMutation(teamsModule, 'addMember')
export const useRemoveTeamMember = bindMutation(teamsModule, 'removeMember')
```

88 lines become ~25. The five mutations bind — each takes one object input. The two queries keep hand-rolled bodies because `bindQuery` demands a non-null second id: `useTeams` is called with one argument at every call site, and `useTeamMembers`'s optional `teamId` must keep fetching all members when it is null (the `states.ts` pattern). The same rule covers the rest of the eleven files: object-input fetchers (`fetchDraftIssues`, `fetchCycles`), slug-keyed deploy-board queries, one-argument settings/analytics/permissions queries, and `staleTime` queries keep thin hand-rolled `useQuery` bodies, and mutations that write the cache (`useUpdateProject`, `useSettings`' feature flags, `useDrafts`' update/publish) keep today's hand-rolled `onSuccess` with `module.invalidates` inlined — the `issue.ts` pattern.

### 3.6 The in-memory adapter (`src/apps/kb/src/api/__tests__/kbTestClient.ts`)

```ts
export interface KbTestSeed {
  tables?: Record<string, KbRow[]>
  uniqueIndexes?: Record<string, string[][]>
  currentUser?: string | null
  failInsertsOn?: string[]
  rpcHandlers?: Record<string, (args?: Record<string, unknown>) => KbResult<unknown>>   // NEW — undeclared name throws
  functions?: Record<string, (args?: { body?: unknown }) => { data: unknown; error: KbError | null }>  // NEW — undeclared name throws
}
```

Mechanism changes: `select` records count/head options (head skips projection and returns the filtered count); `upsert` matches on `onConflict` columns against `uniqueIndexes` (the seed's indexes are live-only, matching `team_members`' partial unique index — `project_members`' `UNIQUE (project_id, profile_id)` is a total constraint, so its upsert concept test must not seed soft-deleted duplicates the live-only matcher would miss); `order` honors `nullsFirst` and adopts Postgres null-ordering defaults (pinned by new adapter tests — the current null-as-`''` comparison is a known fidelity gap this closes); `rpc`/`functions` consult their seed maps and throw `kbTestClient: undeclared rpc "fn"` / `undeclared function "name"` on miss, matching the undeclared-embed discipline. Relation edges join `RELATIONS` in the phase that first needs them, with the concept tests that exercise them.

### 3.7 The recipe, repeated per domain

1. Create `api/<domain>/kbKeys.ts`; move the hook file's inline factories (byte-identical), add named sweep factories for raw literals, add a shape test.
2. Convert `api/<domain>.ts` to `create<Domain>Module(client)`: bodies move unchanged; `db` → `client`; `scoped`/`liveRows`/`unwrap`/`normalizeSingle` replace the local copies; soft deletes route through the map; delete the local `normalizeSingle` and every `if (error) throw`.
3. Build `invalidates` from today's hook `onSuccess` lists — exact arrays, sweeps via the new factories, cross-domain keys as imports.
4. Thin the hook: bind what fits, hand-roll the rest (cache writes stay), construct the module with `kbClient`.
5. Write the concept test through `createKbTestClient` (fetch shaping, payloads, invalidates arrays); declare the relation edges it needs.
6. Run the focused suites, then the full gate (§5).

## 4. Files and expected edits

| File | Change |
|---|---|
| `src/apps/kb/src/api/client.ts` | **New (move + extend).** From `api/issues/client.ts`: header reworded, `KbTable` + 28 members, select/order/upsert options, `KbResult.count`, `KbFunctions`, `functions` on the adapter; `PUBLIC_SCHEMA_TABLES` unchanged. Old file deleted. |
| `src/apps/kb/src/api/runtime.ts` | **New (move + extend).** From `api/issues/runtime.ts`: header reworded, `SOFT_DELETE_STATUS` map, `softDelete` consults it (with status override), payload byte-identical for every existing call site. Old file deleted. |
| `src/apps/kb/src/hooks/queries/bindings.ts` (+ `__tests__/bindings.test.tsx`) | **New (move).** From `hooks/queries/issues/bindings.ts`. No signature changes. Old files deleted. |
| `api/issues/concepts/*.ts` (17), `api/issues/kbKeys.ts`, `api/__tests__/kbTestClient.ts`, `hooks/queries/issues/*.ts` (18, including `index.ts`), all their tests | Import-path updates only (concepts: `../client` → `../../client`, `../runtime` → `../../runtime`; hooks and tests: their `api/issues/client` imports become `api/client`; `./bindings` → `../bindings`). |
| `api/teams.ts`, `api/teams/kbKeys.ts`, `hooks/queries/useTeams.ts` | Pilot conversion per §3.3–3.5. |
| `api/personal.ts`, `api/notifications.ts`, `api/permissions.ts`, `api/analytics.ts`, `api/organisations.ts`, `api/deployBoards.ts` + their new `kbKeys.ts` + hooks | Recipe per domain. `organisations` adds the public-schema routing test; `deployBoards` seeds `functions` for the public-board fetch; `permissions` gets `permissionsKeys.all(org)` with today's literal array. |
| `api/drafts.ts`, `api/planning.ts`, `api/workflows.ts` + `kbKeys.ts` + hooks | Recipe. `drafts` composes `createIssueModule(client)` internally for publish; `workflows` swaps its `vi.mock` test for seeded `rpcHandlers` (asserting `create_workflow_rule` / `update_workflow_rule` / `delete_workflow_rule` arguments) and keeps the malformed-row fail-fast test. |
| `api/projects.ts`, `api/projects/kbKeys.ts` (exists), `hooks/queries/useProjects.ts` | Recipe; head counts and `onConflict` upsert cross the new seam; `useUpdateProject` keeps its hand-rolled detail cache write. |
| `api/settings.ts`, `api/settings/kbKeys.ts`, `hooks/queries/useSettings.ts` | Recipe as **one** concept module, 26 entries; the permissions cross-invalidation imports `permissionsKeys`; OAuth entries get `invalidates: () => []`. |
| `api/__tests__/<domain>.test.ts` (new per domain), `api/__tests__/<domain>Keys.test.ts` (new per domain) | Concept tests + key shape tests per §6. |
| `api/__tests__/kbTestClient.test.ts` | Extended: count/head, onConflict, nullsFirst (incl. Postgres defaults), rpc/functions loud-miss. |
| `api/__tests__/teams.test.ts`, `api/__tests__/workflows.test.ts` | `vi.mock` deleted; pure-helper tests keep; workflows re-tested through the adapter. |
| `contexts/OrganisationContext.tsx` | Constructs `createOrganisationsModule(kbClient)`; no other non-hook consumer change. |
| `CONTEXT.md` | Adds **Concept module** and **KbClient port**; amends the **Issue store** entry to name the widened seam. (These entries already exist in the current working tree; when phase 0 moves the port, update the `KbClient port` entry's "defined in" sentence to the new path.) |

**Untouched:** `types/index.ts`, `lib/workflowContract.ts` and its cases, all migrations/RPCs/pgTAP, `supabaseClient.ts`, the Playwright fixtures and specs (they mock PostgREST at the network layer; the wire requests do not change), every other app, `src/packages/ui`.

## 5. Implementation sequence

Each phase ends green before the next starts: `pnpm --dir src/apps/kb test && pnpm --dir src/apps/kb typecheck && pnpm --dir src/apps/kb lint`.

**Phase 0 — Move the seam, harden the port (no concept migrates yet).**
1. Move the three files (client, runtime, bindings) and fix imports across the kb app; run the gate.
2. Extend the port (Q5) and `KbTable` (Q4); adapter gains the mechanism set (Q10 wave one) with its own tests; `softDelete` map lands with issue payloads pinned by existing tests.
3. Gate + `pnpm --dir src db:test` (database untouched, must stay green).

**Phase 1 — Pilot: teams.** Recipe §3.7, end to end, including the membersRoot sweep and the cross-domain `projectKeys` invalidation. Review the diff against this plan before batching.

**Phase 2 — Small batch:** personal, permissions, analytics, notifications, organisations, deployBoards. One commit per domain.

**Phase 3 — Drafts, planning, workflows.** RPC seeding and the workflows test replacement land here.

**Phase 4 — Projects.** Head counts, `onConflict`, the detail cache write, the tabs trio.

**Phase 5 — Settings.** Internally in three steps with the gate between: (a) flags/roles/permissions/tokens, (b) webhooks + logs, (c) integrations, syncs, OAuth.

**Final verification, narrow to broad:** full kb Vitest; typecheck; lint; `pnpm --dir src db:test`; then the regression run when local prerequisites allow: `pnpm --dir src exec playwright test --config=tests/tests/playwright.config.ts --project=kb-chromium`. No wire request, key array, or payload changed, so Playwright is regression only.

## 6. Test cases and observable contracts

Per migrating domain, through the module's interface with `createKbTestClient`:

- **Fetch shaping.** Org scoping (another organisation's rows invisible), live rows (`deleted_at` filtered), ordering, embed projection (to-one normalization — `normalizeSingle` behavior asserted, not the helper), head counts where used.
- **Mutation payloads.** The soft-delete map: teams delete writes `deleted_at` and leaves `status` untouched; webhooks delete writes `status:'disabled'`; favorites delete writes `status:'deleted'`; drafts publish writes `status:'published'`. Hard delete on role_permissions.
- **Invalidates.** For every mutation: the factory's output equals today's `onSuccess` list exactly, per representative input — including `teamKeys.membersRoot` sweeps and the cross-domain `projectKeys.all` entries. This is the contract that was untestable before.
- **Key shapes.** Every factory's array pinned; every sweep factory's array equal to the literal it replaces.

Worked example (teams): seed two organisations' teams, one deleted; assert `fetch.all` returns the live rows of the caller's organisation in name order; `fetch.members` embeds the member profile; `mutations.delete` soft-deletes via the map (status untouched — pins the policy); `invalidates.removeMember` returns `[['open-kb','teams',org,'members']]`; `invalidates.update` returns the team and project keys; the members insert conflicts against the schema's unique index (declared via `uniqueIndexes`).

Workflows specifics: seeded `rpcHandlers` capture the arguments of the three write RPCs; `fetch.all` parses valid action rows and rejects the whole query on one malformed row (existing contract, now through the adapter); delete flows through `delete_workflow_rule` with the expected payload.

## 7. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Invalidations or key shapes drift invisibly (typecheck cannot see cache keys) | Byte-identical rule + per-domain key shape tests + invalidates asserted as arrays; both prefix-sweep traps (`teamKeys.membersRoot`, and the projects-members literal `useRemoveProjectMember` invalidates) are called out and pinned. |
| Adapter infidelity on new mechanisms (count, nullsFirst defaults, onConflict matching) | Mechanisms land in phase 0 with their own tests before any concept depends on them; loud errors on undeclared rpc/functions/embeds keep tests honest. |
| Nulls-first default change alters existing issue-test expectations | Verified: every Issue concept orders by `created_at`, `sort_order`, `name`, or `role` — none nullable in any seed — so no existing expectation depends on null-as-`''`. Phase 0 still runs the full suite to prove it, and the Postgres-default behavior is pinned in `kbTestClient.test.ts`. |
| `bindQuery` arity surprises (hooks called with different arg counts) | Only queries already called as `(organisationId, id)` with both required bind (Q8's verified list); one-arg, optional-id, `staleTime`, and `(org, enabled)` queries keep hand-rolled bodies with today's signatures, so no call site changes and none typechecks differently. |
| Sequential `await` in `bindMutation` vs today's `Promise.all` | Refetch invalidations are idempotent; order is not observable to callers. Noted, accepted. |
| Settings is 26 exports of churn in one phase | Three internal steps, gate between each; one concept module, no domain split (card 6 keeps its seam-crossing head start). |
| A migrating module's behavior silently changes (select strings, error mapping) | Bodies move verbatim; `unwrap` throws the same `error` object; concept tests assert the shapes the hooks consumed before. |
| Non-hook consumer breaks | Exactly one function consumer (`OrganisationContext`); the only other non-hook imports are the pure helpers Q13 keeps exported (`buildTeamSlug`, `buildProjectIdentifier`, `buildDeployBoardSlug`, `defaultProjectTabsForProject`); grep-verified (`src/tests` imports nothing from these modules). |

## 8. Out of scope

- Redesigning `bindQuery`/`bindMutation` (arity generalization, cache-write support) — card 2's residual mechanism.
- Splitting settings into per-domain modules — card 6.
- Unifying soft-delete payloads across tables; changing any key array; any DB migration, RPC, or pgTAP change.
- The Project view kit, the tab registry, issue-detail sections, the top-bar search hoist, the E2E fixture seam (cards 3, 4, 5, 7, 8).
- Other apps, `src/packages/ui`, the Playwright fixtures.

## 9. Definition of done

1. No file under `src/apps/kb/src/api` imports `supabaseClient` except `api/client.ts`; all twelve modules are concept modules behind the port; hooks construct them with `kbClient`.
2. Every query key in the app is produced by a `kbKeys` module — grep for `['open-kb'` finds hits only in `api/**/kbKeys.ts` (and `api/issues/kbKeys.ts`).
3. Every mutation's invalidation comes from a tested `invalidates` factory; the four cache writes (`useUpdateProject`, feature flags, drafts ×2) are the only hand-rolled `onSuccess` bodies — three invalidate through `module.invalidates` alongside, and the feature-flags write is its own refresh (its `invalidates` returns `[]`).
4. Soft-delete payloads byte-identical, declared once in `SOFT_DELETE_STATUS`; unknown tables throw.
5. The in-memory adapter covers count/head, `onConflict`, `nullsFirst`, seeded `rpc` and `functions`, each with its own tests; the workflows `vi.mock` is gone.
6. Each migrated domain has a concept test and a key shape test; every pre-existing test stays green.
7. `CONTEXT.md` defines **Concept module** and **KbClient port**, and the Issue store entry names the widened seam.
8. `pnpm --dir src/apps/kb test`, `typecheck`, `lint`, and `pnpm --dir src db:test` pass; the kb Playwright project passes when its local prerequisites are available.