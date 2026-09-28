// Moved from hooks/queries/useWorkflows.ts. Arrays are byte-identical to today's —
// consumers (react-query caches) depend on these exact shapes.
export const workflowKeys = {
  project: (organisationId: string | null, projectId: string | null) =>
    ['open-kb', 'workflows', organisationId, projectId] as const,
}