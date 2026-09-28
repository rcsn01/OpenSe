// Project query keys. Moved verbatim from hooks/queries/useProjects.ts: same factories,
// same arrays, same nullable-ID signatures — consumers depend on these exact shapes.
// A dependency-neutral home so API modules can reference Project keys (e.g. the Issue
// concept's write-refresh metadata) without importing a React Query hook file.
export const projectKeys = {
  all: (organisationId: string | null) => ['open-kb', 'projects', organisationId] as const,
  detail: (organisationId: string | null, projectId: string | null) =>
    ['open-kb', 'projects', organisationId, 'detail', projectId] as const,
  members: (organisationId: string | null, projectId: string | null) =>
    ['open-kb', 'projects', organisationId, 'members', projectId] as const,
  tabs: (organisationId: string | null, projectId: string | null) =>
    ['open-kb', 'projects', organisationId, 'tabs', projectId] as const,
  summary: (organisationId: string | null) => ['open-kb', 'project-summary', organisationId] as const,
  // The org-wide sweep today's useRemoveProjectMember invalidates as a raw literal.
  membersRoot: (organisationId: string | null) =>
    ['open-kb', 'projects', organisationId, 'members'] as const,
}