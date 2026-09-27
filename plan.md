# Implementation plan — Issue write refresh policy

**Status:** Ready to implement; recommended decisions are resolved below.
**Scope:** Option 1 from the architecture review: declare the Issue create/update cache-refresh policy with the Issue store, while preserving current query-cache behavior and hook call sites.
**Domain language:** Issue, Project, and Issue store are already defined in `CONTEXT.md`; no new domain term or glossary edit is needed.

## 1. Current state and friction

The Issue store's concept module is `src/apps/kb/src/api/issues/concepts/issue.ts`. Its factory returns `keys`, `fetch`, and `mutations`, but no refresh metadata. `src/apps/kb/src/hooks/queries/issues/issue.ts` therefore spells out the cache policy inside `useCreateIssue` and `useUpdateIssue`.

Sibling concept modules already return `invalidates` metadata, and `bindMutation` executes that metadata. Issue writes are the deliberate exception because their hooks also patch the detail cache with `queryClient.setQueryData`.

The hand-written behavior today is:

| Mutation | Detail cache | Issue list prefix | Activity key | Project summary |
|---|---|---|---|---|
| Create | Set to returned Issue | Invalidate `issueKeys.all(org)` | Invalidate using the returned Issue ID | Invalidate `projectKeys.summary(org)` |
| Update | Set to returned Issue | Invalidate `issueKeys.all(org)` | Invalidate using the returned Issue ID | Do not invalidate |

The create activity key cannot be determined from `IssueInput`; it must use the ID returned by the successful mutation. The Project key factory currently lives in the React Query hook file `hooks/queries/useProjects.ts`. Importing it from the Issue store would create an API-module-to-hook dependency, so its pure key definition needs a dependency-neutral home first.

## 2. Recommended decisions (applied)

1. **Keep scope narrow.** Change only Issue create/update invalidation ownership and the location from which `projectKeys` is imported. Do not migrate other Issue concepts or sibling data modules.
2. **Keep the Issue store independent of React Query.** It declares the keys affected by a successful write; the hook continues to execute `queryClient` operations.
3. **Keep Issue hooks explicit.** `useCreateIssue` and `useUpdateIssue` retain their hook names, input types, mutation behavior, and `setQueryData` detail-cache patch. They do not move to `bindMutation`, which has no detail-cache patch behavior. Leave `bindMutation` unchanged.
4. **Move `projectKeys` to a pure key module.** Add `src/apps/kb/src/api/projects/kbKeys.ts`, keep every existing key array byte-identical, and re-export `projectKeys` from `hooks/queries/useProjects.ts`. The Issue concept imports from the pure key module, never from a hook.
5. **Preserve the exact invalidation set.** Create invalidates the Issue list prefix, the created Issue's Activity key, and Project summary. Update invalidates the Issue list prefix and the updated Issue's Activity key only. Neither mutation declares the detail key in its metadata: the hook patches that cache entry directly, and the `issueKeys.all(org)` prefix sweep still marks the patched detail entry stale for refetch, exactly as today.
6. **Keep callers and persistence unchanged.** No consumer import or call-site changes; no database, `KbClient`, activity-journaling, mutation input, or wire-shape changes.

## 3. Target design

### 3.1 Project key ownership

Move the existing `projectKeys` object from `src/apps/kb/src/hooks/queries/useProjects.ts` to `src/apps/kb/src/api/projects/kbKeys.ts`. This module contains key construction only: no React, TanStack Query, database client, or hook imports.

`useProjects.ts` imports the key object for its own hooks and re-exports it under the existing name. Existing imports in `useTeams.ts`, `usePlanning.ts`, and `useDrafts.ts` can continue importing from `useProjects.ts`; no consumer call site or key shape changes.

Add a focused test for all five existing key factories—`all`, `detail`, `members`, `tabs`, and `summary`—including nullable IDs where applicable. This makes the location move behavior-preserving rather than an opportunity to rename or reshape keys.

### 3.2 Issue invalidation metadata

Extend the object returned by `createIssueModule` with `invalidates` metadata for its two writes. Keep the metadata as pure key selection; it must not import or call React Query.

The intended behavior is equivalent to:

```ts
invalidates: {
  create: (input, issue) => [
    issueKeys.all(input.organisation_id),
    issueKeys.activities(input.organisation_id, issue.id),
    projectKeys.summary(input.organisation_id),
  ],
  update: (input, issue) => [
    issueKeys.all(input.organisation_id),
    issueKeys.activities(input.organisation_id, issue.id),
  ],
}
```

Use the returned Issue for the Activity key in both cases. Create has no Issue ID in its input; using the result makes this dependency explicit. Use the organisation from the mutation input, matching current behavior. Do not add the Project summary key to update: changing Issue fields does not change the summary's Issue count, and current behavior deliberately does not refresh it.

The two-argument shape is deliberate and differs from the sibling concepts' one-argument `invalidates` functions: it captures the returned-Issue dependency, and it does not match `bindMutation`'s single-argument invalidation type, so TypeScript rejects any attempt to bind this module through the generic binder.

### 3.3 Hook execution

Keep the explicit `useCreateIssue` and `useUpdateIssue` bodies in `hooks/queries/issues/issue.ts`:

1. Run the same Issue store mutation.
2. Patch `issueKeys.detail(input.organisation_id, issue.id)` with the returned Issue using `setQueryData`.
3. Ask the Issue module for the successful write's invalidation keys.
4. Pass those keys to `queryClient.invalidateQueries`, preserving the current parallel invalidation behavior with `Promise.all`.

Remove the hook file's direct `projectKeys` import after the Issue module owns that policy. Keep its `issueKeys` use for the detail-cache key. Do not change `issueKeys`, its arrays, mutation input shape, or the order of the detail patch and refresh work. TanStack Query still owns execution and cache state; the Issue store owns which Issue write results make which keys stale.

## 4. Files and expected edits

| File | Change |
|---|---|
| `src/apps/kb/src/api/projects/kbKeys.ts` | **New.** Move the existing `projectKeys` factory here without changing its key arrays. |
| `src/apps/kb/src/hooks/queries/useProjects.ts` | Import the moved factory, keep using it locally, and re-export `projectKeys` for existing imports. |
| `src/apps/kb/src/api/issues/concepts/issue.ts` | Import `projectKeys` from the pure key module; add create/update invalidation metadata to the returned Issue module. |
| `src/apps/kb/src/hooks/queries/issues/issue.ts` | Consume Issue module metadata after `setQueryData`; remove direct Project summary invalidation and the `projectKeys` import. |
| `src/apps/kb/src/api/__tests__/projectKeys.test.ts` | **New.** Assert the existing Project key arrays are unchanged. |
| `src/apps/kb/src/api/issues/__tests__/issue.test.ts` | Extend create/update tests to assert exact invalidation keys returned by the Issue module. |
| `src/apps/kb/src/hooks/queries/issues/__tests__/issue.test.tsx` | **New.** Exercise both hooks with a QueryClient and a controlled Issue-module test double; assert metadata execution, detail-cache patching, and the different create/update invalidation sets. |

**Untouched:** `src/apps/kb/src/hooks/queries/issues/bindings.ts`, all other concept modules, `KbClient` and its adapters, mutation consumers, database migrations/tests, Playwright fixtures, and `CONTEXT.md`.

## 5. Implementation sequence

### Phase 1 — Establish stable Project key ownership

1. Add `api/projects/kbKeys.ts` with the current `projectKeys` implementation copied verbatim.
2. Update `hooks/queries/useProjects.ts` to import and re-export the factory. Preserve its current named export so existing internal imports continue to resolve.
3. Add the pure key-shape test for all five factories.
4. Run the focused key test and TypeScript check before moving on.

### Phase 2 — Declare Issue write policy

1. Add `invalidates.create` and `invalidates.update` to `createIssueModule` using the exact key sets in §3.2.
2. Extend the existing create and update module tests in `api/issues/__tests__/issue.test.ts`. Use the returned Issue from each mutation when asserting metadata, so the test proves create uses the persisted result ID for its Activity key.
3. Assert exact arrays, including that update does not return Project summary and neither returns a detail key.

### Phase 3 — Wire hooks to the declared policy

1. Change `useCreateIssue` and `useUpdateIssue` to consume their corresponding Issue module invalidation metadata.
2. Preserve the detail-cache patch and parallel invalidation behavior.
3. Add QueryClient hook tests. Seed detail, Issue list, Activity, and Project summary cache entries; after create, assert the detail is patched and the expected three key prefixes are invalidated. After update, assert detail/list/Activity behavior and confirm Project summary remains valid.
4. Use a controlled Issue-module test double for the hook test; test the real metadata calculations separately through `createIssueModule(createKbTestClient(...))`. Do not add a new dependency-injection factory solely for the test.

### Phase 4 — Verify the finished slice

Run checks from narrow to broad:

1. Focused Vitest suites for `projectKeys`, the Issue concept, and the Issue hook tests.
2. `pnpm --dir src/apps/kb typecheck`.
3. `pnpm --dir src/apps/kb test`.
4. Run the existing `kb-chromium` Playwright project when its local app/database prerequisites are available. The implementation changes no visible UI or wire behavior, so this is a regression check rather than a new interaction requirement.

## 6. Test cases and observable contracts

### Project key factory

- `all(org)` retains `['open-kb', 'projects', org]`.
- `detail(org, projectId)` retains `['open-kb', 'projects', org, 'detail', projectId]`.
- `members(org, projectId)` retains `['open-kb', 'projects', org, 'members', projectId]`.
- `tabs(org, projectId)` retains `['open-kb', 'projects', org, 'tabs', projectId]`.
- `summary(org)` retains `['open-kb', 'project-summary', org]`.

### Issue module metadata

- Create returns the Issue list prefix, Activity key for the returned Issue ID, and Project summary key, all for the input Organisation.
- Update returns the Issue list prefix and Activity key for the returned Issue ID, all for the input Organisation.
- Update does not invalidate Project summary; neither mutation declares the detail key.
- Metadata calculation performs no I/O and does not change the mutation result or journaling behavior.

### Hook behavior

- Both mutation hooks retain their current public names and input types.
- A successful mutation patches the returned Issue into the detail key before completing invalidation work.
- Create invalidates list, Activity, and Project summary; update invalidates list and Activity only.
- A failed mutation does not run success invalidation work.
- Invalidation remains prefix-based through the existing query-key factories; no raw key literals are introduced.

## 7. Risks and mitigations

| Risk | Mitigation |
|---|---|
| Create invalidates the wrong Activity key because its ID is not in the input | Make metadata accept the returned Issue and assert the returned ID in the module test. |
| Moving `projectKeys` accidentally changes cache identity | Copy all factories unchanged, re-export the named value from `useProjects.ts`, and assert all five key arrays. |
| Issue store imports a React hook to reach Project keys | Put the pure factory in `api/projects/kbKeys.ts`; the Issue module imports only that module. |
| Update begins refreshing Project summary unnecessarily | Assert the exact update key list and the hook-level Project summary cache remains valid. |
| Cache patch is lost while centralizing refresh intent | Keep `setQueryData` explicit in both hooks and assert the detail cache after each mutation. |
| The generic binder grows to handle a special case | Leave `bindMutation` unchanged; Issue hooks remain explicit because they patch detail data. |

## 8. Out of scope

- Refactoring `bindMutation` or other Issue concept hooks.
- Changing query-key arrays, names, prefixes, or cache semantics.
- Invalidating Project summary after Issue update.
- Moving Project data reads or Issue aggregate reads.
- Changing Issue writes, journaling, notifications, Supabase behavior, or database contracts.
- Adding broad test-only injection points, new dependencies, or new domain vocabulary.
- Editing other applications or project layout.

## 9. Definition of done

1. The Issue concept module declares successful create/update refresh policy without importing React Query.
2. Both Issue hooks consume that policy and still patch their detail cache exactly as before.
3. Create and update invalidate exactly the keys documented in §6; update does not invalidate Project summary.
4. `projectKeys` is defined in a dependency-neutral module, remains available from `useProjects.ts`, and all existing key arrays are unchanged.
5. No mutation caller, hook name, input shape, database behavior, or wire behavior changes.
6. Focused tests, the full KB Vitest suite, and KB TypeScript typecheck pass; Playwright regression passes when its prerequisites are available.
