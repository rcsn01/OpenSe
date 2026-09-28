// Moved from hooks/queries/useNotifications.ts. Arrays are byte-identical to
// today's — consumers (react-query caches) depend on these exact shapes.
export const notificationKeys = {
  list: (organisationId: string | null, profileId: string | null) =>
    ['open-kb', 'notifications', organisationId, profileId] as const,
  preference: (organisationId: string | null, profileId: string | null) =>
    ['open-kb', 'notifications', organisationId, profileId, 'preference'] as const,
  // The org-wide sweep today's useMarkNotificationRead invalidates as a raw literal.
  all: (organisationId: string | null) => ['open-kb', 'notifications', organisationId] as const,
}