// Moved from hooks/queries/useSettings.ts. Arrays are byte-identical to today's —
// consumers (react-query caches) depend on these exact shapes.
export const settingsKeys = {
  featureFlags: (organisationId: string | null) => ['open-kb', 'settings', organisationId, 'feature-flags'] as const,
  permissions: ['open-kb', 'settings', 'app-permissions'] as const,
  roles: (organisationId: string | null) => ['open-kb', 'settings', organisationId, 'roles'] as const,
  apiTokens: (organisationId: string | null) => ['open-kb', 'settings', organisationId, 'api-tokens'] as const,
  webhooks: (organisationId: string | null) => ['open-kb', 'settings', organisationId, 'webhooks'] as const,
  webhookLogs: (organisationId: string | null) => ['open-kb', 'settings', organisationId, 'webhook-logs'] as const,
  organisationIntegrations: (organisationId: string | null) =>
    ['open-kb', 'settings', organisationId, 'organisation-integrations'] as const,
  githubRepositories: (organisationId: string | null) =>
    ['open-kb', 'settings', organisationId, 'github-repositories'] as const,
  githubRepositorySyncs: (organisationId: string | null) =>
    ['open-kb', 'settings', organisationId, 'github-repository-syncs'] as const,
  slackProjectSyncs: (organisationId: string | null) =>
    ['open-kb', 'settings', organisationId, 'slack-project-syncs'] as const,
  outboundProviderSyncs: (organisationId: string | null) =>
    ['open-kb', 'settings', organisationId, 'outbound-provider-syncs'] as const,
}