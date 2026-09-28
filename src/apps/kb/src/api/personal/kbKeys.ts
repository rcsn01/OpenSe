// Moved from hooks/queries/usePersonal.ts. Arrays are byte-identical to today's —
// consumers (react-query caches) depend on these exact shapes.
export const personalKeys = {
  favorites: (organisationId: string | null, profileId: string | null) =>
    ['open-kb', 'personal', organisationId, profileId, 'favorites'] as const,
  recent: (organisationId: string | null, profileId: string | null) =>
    ['open-kb', 'personal', organisationId, profileId, 'recent'] as const,
  // The org-wide sweep today's useRemoveFavorite invalidates as a raw literal.
  all: (organisationId: string | null) => ['open-kb', 'personal', organisationId] as const,
}