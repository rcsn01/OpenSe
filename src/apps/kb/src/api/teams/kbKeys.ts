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