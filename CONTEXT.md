# CONTEXT.md — OpenSe domain glossary

Domain terms as used by the code. Shared vocabulary for design discussions and architecture reviews; new architectural concepts get added here when they are named.

## Open-KB (issue tracking app, `src/apps/kb`)

- **Organisation** — the tenant every row is scoped to (`organisation_id`); all reads and writes are organisation-scoped.
- **Project** — a tracked body of work inside an Organisation; owns tabs (Board, List, Timeline, Overview, Calendar, …).
- **Issue** — a tracked unit of work inside a Project; has a State, priority, assignees, dates; soft-deleted via `deleted_at`.
- **State** — an Issue's status (workflow column); grouped by `group_key` (e.g. `completed`).
- **Label** — a tag on an Issue; linked via label links.
- **Cycle** — a time-boxed period Issues can be assigned to.
- **Comment** — rich-text discussion on an Issue.
- **Activity** — a journalled event on an Issue (`issue_activities`); journaling also fans out notifications to Subscribers.
- **Reaction** — an emoji on an Issue or a Comment.
- **Assignee** — a profile assigned to an Issue.
- **Subscriber** — a profile following an Issue (notification audience).
- **Vote** — a profile's upvote on an Issue.
- **Mention** — a profile reference in Issue content; triggers a notification.
- **Blocker** — an Issue-to-Issue dependency (blocks/blocked-by).
- **Relation** — a generic Issue-to-Issue link (relates/duplicates).
- **External Link** — a URL attached to an Issue.
- **Attachment** — a file on an Issue, stored in Supabase Storage with 1-hour signed URLs.
- **Member profile** — an Organisation member with an Open-KB app seat, available as assignee/mention target.
- **Workflow Rule** — an automation triggered by an Issue event (created, state entered); actions (assign users/team, set due date, add comment, create subtasks) are configured in DB-side rules with pgTAP-tested contracts.
- **Draft** — an unpublished Issue held in the drafts table until published.

## Architectural concepts

- **Issue store** — the module (`src/apps/kb/src/api/issues/**`) that owns all reads and writes of Open-KB Issue concepts: fetch shaping, organisation scoping, soft-delete handling, error mapping, activity journaling and notification fan-out, query keys, and invalidation. Its callers cross one seam: per-concept interfaces (`reactions`, `comments`, `blockers`, …) plus the **KbClient port**. The 2026-09-28 seam-widening is complete; its record lives in the git history (commits a7c48901–52e537fa).
- **Concept module** — the shape every Open-KB data module takes: a factory `create<Concept>Module(client)` returning `{ keys?, fetch, mutations, invalidates }` behind the **KbClient port**. Query keys live in per-concept `kbKeys.ts` modules and are the only legal way to name a cache key; `invalidates` factories are the only legal way to name an invalidation. The Issue store's seventeen concept modules are instances, as are the twelve non-Issue api modules (Project, Team, Cycle, Workflow Rule, Draft, Settings, and the member/organisation lookups); the migration onto the port is complete (commits a7c48901–52e537fa).
- **KbClient port** — the data seam: the PostgREST builder subset (select with count/head, upsert with conflict targets, ordering with nulls-first), storage, Edge Functions, current user, and rpc. Supabase is named only in the production adapter; tests inject the in-memory `createKbTestClient` adapter. Defined in `src/apps/kb/src/api/client.ts`; every api module crosses it.
- **Issue concern module** — the UI-layer mirror of a concept module: a per-concept hook module (`src/apps/kb/src/components/issues/issue-detail/concerns/*`) that owns one Issue concept's whole presence on the detail surface — its per-concept hook bindings, picker selection state, available-list derivation, and command handlers (guard → mutate → reset → toast, via the shared `runIssueCommand` helper). Detail surfaces (toolbar, form rows, sidebar, connections, activity feed) instantiate the concern hooks they render; the react-query cache is the only coordination between surfaces — no concept's data or callbacks are threaded through a parent. `plan.md` documents the deepening.
- **Workflow action contract** — the machine-checked agreement between the TypeScript Workflow Rule contract module (`src/apps/kb/src/lib/workflowContract.ts`) and the database backstop `kb.validate_workflow_action_config`: which Workflow Rule action configs are valid, and which field a violation is reported against. The shared case set (63 cases) lives with the contract module and is mirrored into the pgTAP suite; a parity test keeps both sets in lockstep so neither implementation drifts alone. The database additionally enforces referential checks (member seats, organisation/project scope, state references) that the TypeScript side deliberately does not.