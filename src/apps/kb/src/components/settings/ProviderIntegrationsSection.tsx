import { useState } from 'react'
import { Badge, Button, EmptyState, Input, Select } from '@repo/ui'
import { Activity, AlertTriangle, Clock3, Github, RotateCcw, Slack, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import {
  useCreateGitHubRepository,
  useCreateSlackProjectSync,
  useDeleteGitHubRepository,
  useDeleteSlackProjectSync,
  useDisconnectProviderIntegration,
  useRetryProviderSync,
  useStartGitHubOAuth,
  useStartSlackOAuth,
} from '../../hooks/queries/useSettings'
import type {
  FeatureFlags,
  OpenKbGitHubRepository,
  OpenKbGitHubRepositorySync,
  OpenKbOrganisationIntegration,
  OpenKbOutboundProviderSync,
  OpenKbSlackProjectSync,
  Project,
} from '../../types'
import { formatDateTime } from '../../lib/dateFormatting'
import { providerSyncStatusVariant, providerSyncTitle } from '../../lib/settingsUtils'

type ProviderIntegrationsSectionProps = {
  organisationId: string | null
  featureFlags: FeatureFlags | undefined
  canManageIntegrations: boolean
  organisationIntegrations: OpenKbOrganisationIntegration[]
  githubRepositories: OpenKbGitHubRepository[]
  githubRepositorySyncs: OpenKbGitHubRepositorySync[]
  slackProjectSyncs: OpenKbSlackProjectSync[]
  outboundProviderSyncs: OpenKbOutboundProviderSync[]
  projects: Project[]
}

export const ProviderIntegrationsSection = ({
  organisationId,
  featureFlags,
  canManageIntegrations,
  organisationIntegrations,
  githubRepositories,
  githubRepositorySyncs,
  slackProjectSyncs,
  outboundProviderSyncs,
  projects,
}: ProviderIntegrationsSectionProps) => {
  const createGitHubRepository = useCreateGitHubRepository()
  const deleteGitHubRepository = useDeleteGitHubRepository()
  const createSlackProjectSync = useCreateSlackProjectSync()
  const deleteSlackProjectSync = useDeleteSlackProjectSync()
  const retryProviderSync = useRetryProviderSync()
  const disconnectProviderIntegration = useDisconnectProviderIntegration()
  const startGitHubOAuth = useStartGitHubOAuth()
  const startSlackOAuth = useStartSlackOAuth()
  const [githubOwner, setGithubOwner] = useState('')
  const [githubRepo, setGithubRepo] = useState('')
  const [githubInstallationId, setGithubInstallationId] = useState('')
  const [githubProjectId, setGithubProjectId] = useState('')
  const [slackProjectId, setSlackProjectId] = useState('')
  const [slackChannelId, setSlackChannelId] = useState('')
  const [slackChannelName, setSlackChannelName] = useState('')

  const integrationFlagsEnabled = Boolean(featureFlags?.github_sync_enabled || featureFlags?.slack_sync_enabled)
  const providerConnections = {
    github: organisationIntegrations.find((integration) => integration.provider === 'github') ?? null,
    slack: organisationIntegrations.find((integration) => integration.provider === 'slack') ?? null,
  }

  const handleCreateGitHubRepository = async () => {
    if (!organisationId || !githubOwner.trim() || !githubRepo.trim()) return

    try {
      await createGitHubRepository.mutateAsync({
        organisation_id: organisationId,
        project_id: githubProjectId || null,
        repository_owner: githubOwner,
        repository_name: githubRepo,
        installation_id: githubInstallationId || null,
        default_branch: 'main',
      })
      setGithubOwner('')
      setGithubRepo('')
      setGithubInstallationId('')
      toast.success('GitHub repository linked')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to link GitHub repository')
    }
  }

  const handleDeleteGitHubRepository = async (repositoryId: string) => {
    if (!organisationId) return

    try {
      await deleteGitHubRepository.mutateAsync({ organisationId, repositoryId })
      toast.success('GitHub repository removed')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to remove GitHub repository')
    }
  }

  const handleCreateSlackProjectSync = async () => {
    if (!organisationId || !slackProjectId || !slackChannelId.trim()) return

    try {
      await createSlackProjectSync.mutateAsync({
        organisation_id: organisationId,
        project_id: slackProjectId,
        channel_id: slackChannelId,
        channel_name: slackChannelName || null,
      })
      setSlackChannelId('')
      setSlackChannelName('')
      toast.success('Slack project channel linked')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to link Slack channel')
    }
  }

  const handleDeleteSlackProjectSync = async (syncId: string) => {
    if (!organisationId) return

    try {
      await deleteSlackProjectSync.mutateAsync({ organisationId, syncId })
      toast.success('Slack channel removed')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to remove Slack channel')
    }
  }

  const handleRetryProviderSync = async (sync: OpenKbOutboundProviderSync) => {
    if (!organisationId) return

    try {
      await retryProviderSync.mutateAsync({
        organisationId,
        provider: sync.provider,
        syncId: sync.id,
      })
      toast.success('Sync requeued')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to retry sync')
    }
  }

  const handleStartProviderOAuth = async (provider: 'github' | 'slack') => {
    if (!organisationId) return

    try {
      const input = {
        organisationId,
        returnTo: `${window.location.origin}${window.location.pathname}`,
      }
      const url = provider === 'github'
        ? await startGitHubOAuth.mutateAsync(input)
        : await startSlackOAuth.mutateAsync(input)
      window.location.assign(url)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : `Failed to start ${provider} OAuth`)
    }
  }

  const handleDisconnectProvider = async (provider: 'github' | 'slack') => {
    if (!organisationId) return

    try {
      await disconnectProviderIntegration.mutateAsync({ organisationId, provider })
      toast.success(`${provider === 'github' ? 'GitHub' : 'Slack'} disconnected`)
    } catch (error) {
      toast.error(error instanceof Error ? error.message : `Failed to disconnect ${provider}`)
    }
  }

  if (!integrationFlagsEnabled) return null

  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] px-4 py-3">
        <div className="flex items-center gap-2">
          <Github className="h-4 w-4 text-[var(--color-muted-foreground)]" />
          <h2 className="text-sm font-semibold">GitHub and Slack setup</h2>
        </div>
        <Badge variant={canManageIntegrations ? 'success' : 'neutral'}>{organisationIntegrations.length} connections</Badge>
      </div>
      <div className="grid gap-3 border-b border-[var(--color-border)] p-4 md:grid-cols-2">
        {([
          { provider: 'github' as const, label: 'GitHub', icon: Github, enabled: Boolean(featureFlags?.github_sync_enabled), connection: providerConnections.github },
          { provider: 'slack' as const, label: 'Slack', icon: Slack, enabled: Boolean(featureFlags?.slack_sync_enabled), connection: providerConnections.slack },
        ]).filter((item) => item.enabled).map((item) => {
          const Icon = item.icon
          const connected = item.connection?.status === 'connected'
          return (
            <div key={item.provider} className="flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-background)] p-3">
              <div className="flex min-w-0 items-center gap-3">
                <Icon className="h-4 w-4 text-[var(--color-muted-foreground)]" />
                <div className="min-w-0">
                  <div className="text-sm font-medium">{item.label}</div>
                  <div className="mt-1 text-xs text-[var(--color-muted-foreground)]">
                    {connected ? `Connected${item.connection?.updated_at ? ` · updated ${formatDateTime(item.connection.updated_at)}` : ''}` : 'Not connected'}
                  </div>
                </div>
              </div>
              <div className="flex items-center gap-2">
                <Badge variant={connected ? 'success' : item.connection ? 'warning' : 'neutral'}>{item.connection?.status ?? 'not connected'}</Badge>
                <Button
                  type="button"
                  variant="outline"
                  disabled={!canManageIntegrations || startGitHubOAuth.isPending || startSlackOAuth.isPending}
                  onClick={() => handleStartProviderOAuth(item.provider)}
                >
                  {connected ? 'Reconnect' : 'Connect'}
                </Button>
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label={`Disconnect ${item.label}`}
                  disabled={!canManageIntegrations || !item.connection || item.connection.status === 'disconnected' || disconnectProviderIntegration.isPending}
                  onClick={() => handleDisconnectProvider(item.provider)}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          )
        })}
      </div>
      <div className="grid gap-4 p-4 xl:grid-cols-2">
        {featureFlags?.github_sync_enabled ? (
          <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-background)] p-4">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Github className="h-4 w-4 text-[var(--color-muted-foreground)]" />
                <h3 className="text-sm font-semibold">GitHub repositories</h3>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleStartProviderOAuth('github')}
                disabled={!canManageIntegrations || startGitHubOAuth.isPending}
                loading={startGitHubOAuth.isPending}
              >
                <Github className="h-4 w-4" />
                Connect GitHub
              </Button>
            </div>
            <div className="grid gap-2 md:grid-cols-2">
              <Input value={githubOwner} onChange={(event) => setGithubOwner(event.target.value)} placeholder="owner" disabled={!canManageIntegrations} />
              <Input value={githubRepo} onChange={(event) => setGithubRepo(event.target.value)} placeholder="repository" disabled={!canManageIntegrations} />
              <Input value={githubInstallationId} onChange={(event) => setGithubInstallationId(event.target.value)} placeholder="installation id" disabled={!canManageIntegrations} />
              <Select
                aria-label="GitHub project"
                className="border border-[var(--color-border)] bg-[var(--color-background)]"
                value={githubProjectId}
                onChange={(event) => setGithubProjectId(event.target.value)}
                disabled={!canManageIntegrations}
                options={[
                  { value: '', label: 'No project mapping' },
                  ...projects.map((project) => ({ value: project.id, label: `${project.identifier} · ${project.name}` })),
                ]}
              />
            </div>
            <Button
              type="button"
              className="mt-3"
              onClick={handleCreateGitHubRepository}
              disabled={!canManageIntegrations || !githubOwner.trim() || !githubRepo.trim()}
              loading={createGitHubRepository.isPending}
            >
              <Github className="h-4 w-4" />
              Link repository
            </Button>
            <div className="mt-4 divide-y divide-[var(--color-border)] rounded-[var(--radius-md)] border border-[var(--color-border)]">
              {githubRepositories.length === 0 ? (
                <EmptyState title="No GitHub repositories" description="" />
              ) : githubRepositories.map((repository) => (
                <div key={repository.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{repository.repository_owner}/{repository.repository_name}</div>
                    <div className="mt-1 text-xs text-[var(--color-muted-foreground)]">
                      {repository.project_id ? projects.find((project) => project.id === repository.project_id)?.name ?? 'Mapped project' : 'No project mapping'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={repository.status === 'active' ? 'success' : 'neutral'}>{repository.status ?? 'active'}</Badge>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label="Remove GitHub repository"
                      disabled={!canManageIntegrations || deleteGitHubRepository.isPending}
                      onClick={() => handleDeleteGitHubRepository(repository.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
            {githubRepositorySyncs.length > 0 ? (
              <div className="mt-4 rounded-[var(--radius-md)] border border-[var(--color-border)]">
                <div className="border-b border-[var(--color-border)] px-3 py-2 text-xs font-semibold uppercase text-[var(--color-muted-foreground)]">Recent GitHub events</div>
                <div className="max-h-56 divide-y divide-[var(--color-border)] overflow-y-auto">
                  {githubRepositorySyncs.slice(0, 8).map((sync) => (
                    <div key={sync.id} className="flex items-center justify-between gap-3 p-3 text-sm">
                      <span className="min-w-0 truncate">{sync.title ?? sync.name ?? sync.sync_type ?? 'GitHub event'}</span>
                      <Badge variant={sync.status === 'received' ? 'success' : 'neutral'}>{sync.status ?? 'queued'}</Badge>
                    </div>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {featureFlags?.slack_sync_enabled ? (
          <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-background)] p-4">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Slack className="h-4 w-4 text-[var(--color-muted-foreground)]" />
                <h3 className="text-sm font-semibold">Slack project channels</h3>
              </div>
              <Button
                type="button"
                variant="outline"
                onClick={() => handleStartProviderOAuth('slack')}
                disabled={!canManageIntegrations || startSlackOAuth.isPending}
                loading={startSlackOAuth.isPending}
              >
                <Slack className="h-4 w-4" />
                Connect Slack
              </Button>
            </div>
            <div className="grid gap-2 md:grid-cols-2">
              <Select
                aria-label="Slack project"
                className="border border-[var(--color-border)] bg-[var(--color-background)]"
                value={slackProjectId}
                onChange={(event) => setSlackProjectId(event.target.value)}
                disabled={!canManageIntegrations}
                options={[
                  { value: '', label: 'Select project' },
                  ...projects.map((project) => ({ value: project.id, label: `${project.identifier} · ${project.name}` })),
                ]}
              />
              <Input value={slackChannelId} onChange={(event) => setSlackChannelId(event.target.value)} placeholder="C0123456789" disabled={!canManageIntegrations} />
              <Input value={slackChannelName} onChange={(event) => setSlackChannelName(event.target.value)} placeholder="#project-updates" disabled={!canManageIntegrations} />
            </div>
            <Button
              type="button"
              className="mt-3"
              onClick={handleCreateSlackProjectSync}
              disabled={!canManageIntegrations || !slackProjectId || !slackChannelId.trim()}
              loading={createSlackProjectSync.isPending}
            >
              <Slack className="h-4 w-4" />
              Link channel
            </Button>
            <div className="mt-4 divide-y divide-[var(--color-border)] rounded-[var(--radius-md)] border border-[var(--color-border)]">
              {slackProjectSyncs.length === 0 ? (
                <EmptyState title="No Slack channels" description="" />
              ) : slackProjectSyncs.map((sync) => (
                <div key={sync.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{sync.channel_name || sync.channel_id}</div>
                    <div className="mt-1 text-xs text-[var(--color-muted-foreground)]">
                      {projects.find((project) => project.id === sync.project_id)?.name ?? 'Mapped project'}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={sync.status === 'active' ? 'success' : sync.status === 'received' ? 'info' : 'neutral'}>{sync.status ?? 'active'}</Badge>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label="Remove Slack channel"
                      disabled={!canManageIntegrations || deleteSlackProjectSync.isPending}
                      onClick={() => handleDeleteSlackProjectSync(sync.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {integrationFlagsEnabled ? (
          <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-background)] p-4 xl:col-span-2">
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <Activity className="h-4 w-4 text-[var(--color-muted-foreground)]" />
                <h3 className="text-sm font-semibold">Outbound sync queue</h3>
              </div>
              <Badge variant={outboundProviderSyncs.some((sync) => sync.status === 'failed') ? 'warning' : 'neutral'}>
                {outboundProviderSyncs.length} queued
              </Badge>
            </div>
            <div className="divide-y divide-[var(--color-border)] rounded-[var(--radius-md)] border border-[var(--color-border)]">
              {outboundProviderSyncs.length === 0 ? (
                <EmptyState title="No outbound syncs" description="" />
              ) : outboundProviderSyncs.slice(0, 12).map((sync) => {
                const canRetrySync = canManageIntegrations && sync.status !== 'processed'
                return (
                  <div key={`${sync.provider}-${sync.id}`} className="flex flex-wrap items-start justify-between gap-3 p-3">
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        {sync.provider === 'github' ? (
                          <Github className="h-4 w-4 text-[var(--color-muted-foreground)]" />
                        ) : (
                          <Slack className="h-4 w-4 text-[var(--color-muted-foreground)]" />
                        )}
                        <span className="min-w-0 truncate text-sm font-medium">{providerSyncTitle(sync)}</span>
                        <Badge variant={providerSyncStatusVariant(sync.status)}>{sync.status ?? 'queued'}</Badge>
                      </div>
                      <div className="mt-1 flex flex-wrap gap-x-4 gap-y-1 text-xs text-[var(--color-muted-foreground)]">
                        <span>{sync.provider === 'github' ? 'GitHub' : 'Slack'}{sync.target ? ` · ${sync.target}` : ''}</span>
                        <span>{sync.attempt_count} attempts</span>
                        <span className="inline-flex items-center gap-1">
                          <Clock3 className="h-3.5 w-3.5" />
                          {sync.processed_at ? `Processed ${formatDateTime(sync.processed_at)}` : `Next ${formatDateTime(sync.next_retry_at)}`}
                        </span>
                      </div>
                      {sync.last_error_text ? (
                        <div className="mt-2 flex items-start gap-2 text-xs text-[var(--color-destructive)]">
                          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
                          <span className="line-clamp-2">{sync.last_error_text}</span>
                        </div>
                      ) : null}
                    </div>
                    <Button
                      type="button"
                      size="icon"
                      variant="ghost"
                      aria-label="Retry sync"
                      disabled={!canRetrySync || retryProviderSync.isPending}
                      onClick={() => handleRetryProviderSync(sync)}
                    >
                      <RotateCcw className="h-4 w-4" />
                    </Button>
                  </div>
                )
              })}
            </div>
          </div>
        ) : null}
      </div>
    </section>
  )
}
