import { Badge, EmptyState } from '@repo/ui'
import { OpenKbPageShell } from '../../components/OpenKbPageShell'
import { ApiTokensSection } from '../../components/settings/ApiTokensSection'
import { FeatureFlagsSection } from '../../components/settings/FeatureFlagsSection'
import { ProviderIntegrationsSection } from '../../components/settings/ProviderIntegrationsSection'
import { RolePermissionsSection } from '../../components/settings/RolePermissionsSection'
import { WebhooksSection } from '../../components/settings/WebhooksSection'
import { useOrganisation } from '../../contexts/OrganisationContext'
import { useMyPermissions } from '../../hooks/queries/usePermissions'
import {
  useAppPermissions,
  useApiTokens,
  useFeatureFlags,
  useGitHubRepositories,
  useGitHubRepositorySyncs,
  useOrganisationIntegrations,
  useOutboundProviderSyncs,
  useRoles,
  useSlackProjectSyncs,
  useWebhookLogs,
  useWebhooks,
} from '../../hooks/queries/useSettings'
import { useProjects } from '../../hooks/queries/useProjects'

export const SettingsPage = () => {
  const { organisationId } = useOrganisation()
  const { data: myPermissions = [] } = useMyPermissions(organisationId)
  const canManageIntegrations = myPermissions.includes('settings.integrations.manage')
  const canManageAutomation = myPermissions.includes('automation.manage')
  const canManageRoles = myPermissions.includes('settings.roles.manage')
  const { data: featureFlags, isLoading: flagsLoading } = useFeatureFlags(organisationId)
  const { data: apiTokens = [], isLoading: apiTokensLoading } = useApiTokens(organisationId, Boolean(featureFlags?.api_tokens_enabled))
  const integrationFlagsEnabled = Boolean(featureFlags?.github_sync_enabled || featureFlags?.slack_sync_enabled)
  const { data: organisationIntegrations = [] } = useOrganisationIntegrations(organisationId, integrationFlagsEnabled)
  const { data: githubRepositories = [], isLoading: githubRepositoriesLoading } = useGitHubRepositories(organisationId, Boolean(featureFlags?.github_sync_enabled))
  const { data: githubRepositorySyncs = [], isLoading: githubSyncsLoading } = useGitHubRepositorySyncs(organisationId, Boolean(featureFlags?.github_sync_enabled))
  const { data: slackProjectSyncs = [], isLoading: slackSyncsLoading } = useSlackProjectSyncs(organisationId, Boolean(featureFlags?.slack_sync_enabled))
  const { data: outboundProviderSyncs = [], isLoading: outboundProviderSyncsLoading } = useOutboundProviderSyncs(organisationId, integrationFlagsEnabled)
  const { data: webhooks = [], isLoading: webhooksLoading } = useWebhooks(organisationId, canManageAutomation)
  const { data: webhookLogs = [], isLoading: webhookLogsLoading } = useWebhookLogs(organisationId, canManageAutomation)
  const { data: appPermissions = [], isLoading: permissionsLoading } = useAppPermissions()
  const { data: roles = [], isLoading: rolesLoading } = useRoles(organisationId)
  const { data: projects = [] } = useProjects(organisationId)
  const pageIsLoading = flagsLoading || permissionsLoading || rolesLoading || apiTokensLoading || webhooksLoading || webhookLogsLoading || githubRepositoriesLoading || githubSyncsLoading || slackSyncsLoading || outboundProviderSyncsLoading

  if (!featureFlags && !flagsLoading) {
    return (
      <OpenKbPageShell>
        <EmptyState title="Settings unavailable" description="Open-KB feature flags were not initialized for this organisation." />
      </OpenKbPageShell>
    )
  }

  // AppPageShell unmounts children while loading; keep workflow drafts and one-time secrets mounted.
  return (
    <>
      {pageIsLoading ? <EmptyState title="Loading Open-KB..." description="" /> : null}
      <div className={pageIsLoading ? 'hidden' : 'contents'} aria-hidden={pageIsLoading}>
        <OpenKbPageShell>
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <h1 className="text-xl font-semibold tracking-normal">Settings</h1>
              <p className="mt-1 text-sm text-[var(--color-muted-foreground)]">Open-KB feature flags, roles, and permissions.</p>
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge variant={canManageIntegrations ? 'success' : 'neutral'}>Integrations</Badge>
              <Badge variant={canManageRoles ? 'success' : 'neutral'}>Roles</Badge>
            </div>
          </div>

          <FeatureFlagsSection
            organisationId={organisationId}
            featureFlags={featureFlags}
            canManageIntegrations={canManageIntegrations}
          />

          <ProviderIntegrationsSection
            organisationId={organisationId}
            featureFlags={featureFlags}
            canManageIntegrations={canManageIntegrations}
            organisationIntegrations={organisationIntegrations}
            githubRepositories={githubRepositories}
            githubRepositorySyncs={githubRepositorySyncs}
            slackProjectSyncs={slackProjectSyncs}
            outboundProviderSyncs={outboundProviderSyncs}
            projects={projects}
          />

          <WebhooksSection
            organisationId={organisationId}
            canManageAutomation={canManageAutomation}
            webhooks={webhooks}
            webhookLogs={webhookLogs}
          />

          <ApiTokensSection
            organisationId={organisationId}
            featureFlags={featureFlags}
            canManageAutomation={canManageAutomation}
            apiTokens={apiTokens}
          />

          <RolePermissionsSection
            organisationId={organisationId}
            roles={roles}
            appPermissions={appPermissions}
            canManageRoles={canManageRoles}
          />
        </OpenKbPageShell>
      </div>
    </>
  )
}
