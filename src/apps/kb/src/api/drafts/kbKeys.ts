// Moved from hooks/queries/useDrafts.ts. Arrays are byte-identical to today's —
// consumers (react-query caches) depend on these exact shapes.
export const draftKeys = {
  list: (organisationId: string | null, profileId: string | null) =>
    ['open-kb', 'draft-issues', organisationId, profileId] as const,
  detail: (organisationId: string | null, draftId: string | null) =>
    ['open-kb', 'draft-issues', organisationId, 'detail', draftId] as const,
  // The org-wide sweep the draft hooks invalidated as raw literals.
  all: (organisationId: string | null) => ['open-kb', 'draft-issues', organisationId] as const,
}