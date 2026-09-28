// The single query key today's useMyPermissions inlines as a raw literal.
export const permissionsKeys = {
  all: (organisationId: string | null) => ['open-kb', 'permissions', organisationId] as const,
}