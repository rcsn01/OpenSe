// Moved from hooks/queries/useDeployBoards.ts. Arrays are byte-identical to
// today's — consumers (react-query caches) depend on these exact shapes.
export const deployBoardKeys = {
  project: (organisationId: string | null, projectId: string | null) =>
    ['open-kb', 'deploy-boards', organisationId, projectId] as const,
  publicBoard: (slug: string | null) => ['open-kb', 'public-deploy-board', slug] as const,
  publicIssues: (slug: string | null) => ['open-kb', 'public-deploy-board-issues', slug] as const,
}