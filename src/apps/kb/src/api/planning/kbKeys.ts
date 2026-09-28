// Moved from hooks/queries/usePlanning.ts. Arrays are byte-identical to today's —
// consumers (react-query caches) depend on these exact shapes.
export const planningKeys = {
  cycles: (organisationId: string | null, projectId?: string | null) =>
    ['open-kb', 'cycles', organisationId, projectId ?? 'all'] as const,
  modules: (organisationId: string | null, projectId?: string | null) =>
    ['open-kb', 'modules', organisationId, projectId ?? 'all'] as const,
  estimatePoints: (organisationId: string | null, projectId?: string | null) =>
    ['open-kb', 'estimate-points', organisationId, projectId ?? 'all'] as const,
  issueCycles: (organisationId: string | null, issueId: string | null) =>
    ['open-kb', 'issue-cycles', organisationId, issueId] as const,
  cycleIssues: (organisationId: string | null, projectId?: string | null) =>
    ['open-kb', 'cycle-issues', organisationId, projectId ?? 'all'] as const,
  issueModules: (organisationId: string | null, issueId: string | null) =>
    ['open-kb', 'issue-modules', organisationId, issueId] as const,
  moduleIssues: (organisationId: string | null, projectId?: string | null) =>
    ['open-kb', 'module-issues', organisationId, projectId ?? 'all'] as const,
  // The org-wide sweeps the hooks invalidated as raw literals: cycles/modules on
  // create, issue-cycles/issue-modules on remove.
  cyclesRoot: (organisationId: string | null) => ['open-kb', 'cycles', organisationId] as const,
  modulesRoot: (organisationId: string | null) => ['open-kb', 'modules', organisationId] as const,
  issueCyclesRoot: (organisationId: string | null) => ['open-kb', 'issue-cycles', organisationId] as const,
  issueModulesRoot: (organisationId: string | null) => ['open-kb', 'issue-modules', organisationId] as const,
}