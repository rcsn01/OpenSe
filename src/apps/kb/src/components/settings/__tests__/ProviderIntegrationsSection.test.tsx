import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  useCreateGitHubRepositoryMock,
  useDeleteGitHubRepositoryMock,
  useCreateSlackProjectSyncMock,
  useDeleteSlackProjectSyncMock,
  useRetryProviderSyncMock,
  useDisconnectProviderIntegrationMock,
  useStartGitHubOAuthMock,
  useStartSlackOAuthMock,
  createGitHubRepositoryMock,
  deleteGitHubRepositoryMock,
  createSlackProjectSyncMock,
  deleteSlackProjectSyncMock,
  retryProviderSyncMock,
  disconnectProviderIntegrationMock,
  startGitHubOAuthMock,
  startSlackOAuthMock,
  toastSuccessMock,
  toastErrorMock,
} = vi.hoisted(() => ({
  useCreateGitHubRepositoryMock: vi.fn(),
  useDeleteGitHubRepositoryMock: vi.fn(),
  useCreateSlackProjectSyncMock: vi.fn(),
  useDeleteSlackProjectSyncMock: vi.fn(),
  useRetryProviderSyncMock: vi.fn(),
  useDisconnectProviderIntegrationMock: vi.fn(),
  useStartGitHubOAuthMock: vi.fn(),
  useStartSlackOAuthMock: vi.fn(),
  createGitHubRepositoryMock: vi.fn(),
  deleteGitHubRepositoryMock: vi.fn(),
  createSlackProjectSyncMock: vi.fn(),
  deleteSlackProjectSyncMock: vi.fn(),
  retryProviderSyncMock: vi.fn(),
  disconnectProviderIntegrationMock: vi.fn(),
  startGitHubOAuthMock: vi.fn(),
  startSlackOAuthMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}))

vi.mock('../../../hooks/queries/useSettings', () => ({
  useCreateGitHubRepository: useCreateGitHubRepositoryMock,
  useDeleteGitHubRepository: useDeleteGitHubRepositoryMock,
  useCreateSlackProjectSync: useCreateSlackProjectSyncMock,
  useDeleteSlackProjectSync: useDeleteSlackProjectSyncMock,
  useRetryProviderSync: useRetryProviderSyncMock,
  useDisconnectProviderIntegration: useDisconnectProviderIntegrationMock,
  useStartGitHubOAuth: useStartGitHubOAuthMock,
  useStartSlackOAuth: useStartSlackOAuthMock,
}))
vi.mock('sonner', () => ({ toast: { success: toastSuccessMock, error: toastErrorMock } }))

import { ProviderIntegrationsSection } from '../ProviderIntegrationsSection'
import type {
  FeatureFlags,
  OpenKbGitHubRepository,
  OpenKbGitHubRepositorySync,
  OpenKbOrganisationIntegration,
  OpenKbOutboundProviderSync,
  OpenKbSlackProjectSync,
  Project,
} from '../../../types'

const organisationId = 'org-1'
const projectId = 'project-1'
const flags = (overrides: Partial<FeatureFlags> = {}): FeatureFlags => ({
  organisation_id: organisationId,
  github_sync_enabled: false,
  slack_sync_enabled: false,
  api_tokens_enabled: true,
  updated_at: '2026-01-01T00:00:00.000Z',
  updated_by: null,
  ...overrides,
})
const makeProject = (overrides: Partial<Project> = {}): Project => ({
  id: projectId,
  organisation_id: organisationId,
  team_id: null,
  name: 'Open-KB E2E',
  identifier: 'OKBE',
  description_text: null,
  status: 'active',
  visibility: 'private',
  sort_order: 0,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: null,
  ...overrides,
})
const makeIntegration = (
  provider: 'github' | 'slack',
  overrides: Partial<OpenKbOrganisationIntegration> = {},
): OpenKbOrganisationIntegration => ({
  id: `${provider}-integration`,
  organisation_id: organisationId,
  integration_id: null,
  provider,
  name: provider,
  status: 'connected',
  external_account_id: null,
  scopes: [],
  expires_at: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: '2026-01-02T00:00:00.000Z',
  deleted_at: null,
  ...overrides,
})
const makeRepository = (overrides: Partial<OpenKbGitHubRepository> = {}): OpenKbGitHubRepository => ({
  id: 'repository-1',
  organisation_id: organisationId,
  project_id: null,
  organisation_integration_id: null,
  repository_owner: 'acme',
  repository_name: 'docs',
  installation_id: null,
  default_branch: 'main',
  status: 'active',
  payload: {},
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: null,
  deleted_at: null,
  ...overrides,
})
const makeRepositorySync = (overrides: Partial<OpenKbGitHubRepositorySync> = {}): OpenKbGitHubRepositorySync => ({
  id: 'github-event-1',
  organisation_id: organisationId,
  project_id: null,
  github_repository_id: null,
  sync_type: null,
  name: null,
  title: null,
  status: 'received',
  external_id: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: null,
  deleted_at: null,
  ...overrides,
})
const makeSlackSync = (overrides: Partial<OpenKbSlackProjectSync> = {}): OpenKbSlackProjectSync => ({
  id: 'slack-sync-1',
  organisation_id: organisationId,
  project_id: projectId,
  organisation_integration_id: null,
  channel_id: 'C0123456789',
  channel_name: '#general',
  status: 'active',
  external_id: null,
  payload: {},
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: null,
  deleted_at: null,
  ...overrides,
})
const makeOutboundSync = (status: string | null, id = `outbound-${status ?? 'null'}`): OpenKbOutboundProviderSync => ({
  id,
  organisation_id: organisationId,
  provider: 'github',
  project_id: projectId,
  issue_id: null,
  comment_id: null,
  title: null,
  status,
  external_id: null,
  attempt_count: 1,
  next_retry_at: null,
  processed_at: null,
  last_error_text: null,
  target: null,
  payload: {},
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: null,
  deleted_at: null,
})

const renderProvider = (overrides: Partial<ComponentProps<typeof ProviderIntegrationsSection>> = {}) => render(
  <ProviderIntegrationsSection
    organisationId={organisationId}
    featureFlags={flags()}
    canManageIntegrations
    organisationIntegrations={[]}
    githubRepositories={[]}
    githubRepositorySyncs={[]}
    slackProjectSyncs={[]}
    outboundProviderSyncs={[]}
    projects={[makeProject()]}
    {...overrides}
  />,
)

beforeEach(() => {
  vi.clearAllMocks()
  createGitHubRepositoryMock.mockResolvedValue(makeRepository())
  deleteGitHubRepositoryMock.mockResolvedValue(undefined)
  createSlackProjectSyncMock.mockResolvedValue(makeSlackSync())
  deleteSlackProjectSyncMock.mockResolvedValue(undefined)
  retryProviderSyncMock.mockResolvedValue(true)
  disconnectProviderIntegrationMock.mockResolvedValue(true)
  startGitHubOAuthMock.mockRejectedValue(new Error('OAuth unavailable'))
  startSlackOAuthMock.mockRejectedValue(new Error('OAuth unavailable'))
  useCreateGitHubRepositoryMock.mockReturnValue({ mutateAsync: createGitHubRepositoryMock, isPending: false })
  useDeleteGitHubRepositoryMock.mockReturnValue({ mutateAsync: deleteGitHubRepositoryMock, isPending: false })
  useCreateSlackProjectSyncMock.mockReturnValue({ mutateAsync: createSlackProjectSyncMock, isPending: false })
  useDeleteSlackProjectSyncMock.mockReturnValue({ mutateAsync: deleteSlackProjectSyncMock, isPending: false })
  useRetryProviderSyncMock.mockReturnValue({ mutateAsync: retryProviderSyncMock, isPending: false })
  useDisconnectProviderIntegrationMock.mockReturnValue({ mutateAsync: disconnectProviderIntegrationMock, isPending: false })
  useStartGitHubOAuthMock.mockReturnValue({ mutateAsync: startGitHubOAuthMock, isPending: false })
  useStartSlackOAuthMock.mockReturnValue({ mutateAsync: startSlackOAuthMock, isPending: false })
})

describe('ProviderIntegrationsSection', () => {
  it('renders no setup when both flags are off and retains form state while flags change', async () => {
    const user = userEvent.setup()
    const { rerender } = renderProvider()
    expect(screen.queryByRole('heading', { name: 'GitHub and Slack setup' })).not.toBeInTheDocument()
    expect(useCreateGitHubRepositoryMock).toHaveBeenCalledOnce()
    expect(useCreateSlackProjectSyncMock).toHaveBeenCalledOnce()

    rerender(
      <ProviderIntegrationsSection
        organisationId={organisationId}
        featureFlags={flags({ github_sync_enabled: true })}
        canManageIntegrations
        organisationIntegrations={[]}
        githubRepositories={[]}
        githubRepositorySyncs={[]}
        slackProjectSyncs={[]}
        outboundProviderSyncs={[]}
        projects={[makeProject()]}
      />,
    )
    await user.type(screen.getByPlaceholderText('owner'), 'acme')
    await user.type(screen.getByPlaceholderText('repository'), 'docs')
    rerender(
      <ProviderIntegrationsSection
        organisationId={organisationId}
        featureFlags={flags()}
        canManageIntegrations
        organisationIntegrations={[]}
        githubRepositories={[]}
        githubRepositorySyncs={[]}
        slackProjectSyncs={[]}
        outboundProviderSyncs={[]}
        projects={[makeProject()]}
      />,
    )
    expect(screen.queryByRole('heading', { name: 'GitHub and Slack setup' })).not.toBeInTheDocument()
    rerender(
      <ProviderIntegrationsSection
        organisationId={organisationId}
        featureFlags={flags({ github_sync_enabled: true })}
        canManageIntegrations
        organisationIntegrations={[]}
        githubRepositories={[]}
        githubRepositorySyncs={[]}
        slackProjectSyncs={[]}
        outboundProviderSyncs={[]}
        projects={[makeProject()]}
      />,
    )
    expect(screen.getByPlaceholderText('owner')).toHaveValue('acme')
    expect(screen.getByPlaceholderText('repository')).toHaveValue('docs')
  })

  it('gates GitHub and Slack setup independently and uses project and mapping fallbacks', () => {
    const { rerender } = renderProvider({
      featureFlags: flags({ github_sync_enabled: true }),
      githubRepositories: [makeRepository({ project_id: 'unknown-project' })],
      githubRepositorySyncs: [makeRepositorySync()],
    })

    expect(screen.getByRole('heading', { name: 'GitHub and Slack setup' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'GitHub repositories' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Slack project channels' })).not.toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'No project mapping' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'OKBE · Open-KB E2E' })).toBeInTheDocument()
    expect(screen.getByText('Mapped project')).toBeInTheDocument()
    expect(screen.getByText('GitHub event')).toBeInTheDocument()
    expect(screen.getByText('received')).toBeInTheDocument()

    rerender(
      <ProviderIntegrationsSection
        organisationId={organisationId}
        featureFlags={flags({ slack_sync_enabled: true })}
        canManageIntegrations
        organisationIntegrations={[]}
        githubRepositories={[]}
        githubRepositorySyncs={[]}
        slackProjectSyncs={[]}
        outboundProviderSyncs={[]}
        projects={[makeProject()]}
      />,
    )
    expect(screen.getByRole('heading', { name: 'Slack project channels' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'GitHub repositories' })).not.toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Select project' })).toBeInTheDocument()
  })

  it('passes untrimmed GitHub values and clears only the fields reset after success', async () => {
    const user = userEvent.setup()
    renderProvider({ featureFlags: flags({ github_sync_enabled: true }) })

    await user.type(screen.getByPlaceholderText('owner'), '  acme  ')
    await user.type(screen.getByPlaceholderText('repository'), '  handbook  ')
    await user.type(screen.getByPlaceholderText('installation id'), '  42  ')
    await user.selectOptions(screen.getByRole('combobox', { name: 'GitHub project' }), projectId)
    await user.click(screen.getByRole('button', { name: 'Link repository' }))

    await waitFor(() => expect(createGitHubRepositoryMock).toHaveBeenCalledOnce())
    expect(createGitHubRepositoryMock).toHaveBeenCalledWith({
      organisation_id: organisationId,
      project_id: projectId,
      repository_owner: '  acme  ',
      repository_name: '  handbook  ',
      installation_id: '  42  ',
      default_branch: 'main',
    })
    expect(screen.getByPlaceholderText('owner')).toHaveValue('')
    expect(screen.getByPlaceholderText('repository')).toHaveValue('')
    expect(screen.getByPlaceholderText('installation id')).toHaveValue('')
    expect(screen.getByRole('combobox', { name: 'GitHub project' })).toHaveValue(projectId)
    expect(toastSuccessMock).toHaveBeenCalledWith('GitHub repository linked')
  })

  it('passes Slack channel inputs unchanged and preserves project selection after success', async () => {
    const user = userEvent.setup()
    renderProvider({ featureFlags: flags({ slack_sync_enabled: true }) })

    await user.selectOptions(screen.getByRole('combobox', { name: 'Slack project' }), projectId)
    await user.type(screen.getByPlaceholderText('C0123456789'), '  C0123456789  ')
    await user.type(screen.getByPlaceholderText('#project-updates'), '  #updates  ')
    await user.click(screen.getByRole('button', { name: 'Link channel' }))

    await waitFor(() => expect(createSlackProjectSyncMock).toHaveBeenCalledOnce())
    expect(createSlackProjectSyncMock).toHaveBeenCalledWith({
      organisation_id: organisationId,
      project_id: projectId,
      channel_id: '  C0123456789  ',
      channel_name: '  #updates  ',
    })
    expect(screen.getByRole('combobox', { name: 'Slack project' })).toHaveValue(projectId)
    expect(screen.getByPlaceholderText('C0123456789')).toHaveValue('')
    expect(screen.getByPlaceholderText('#project-updates')).toHaveValue('')
    expect(toastSuccessMock).toHaveBeenCalledWith('Slack project channel linked')
  })

  it('uses the first provider connection and disables unavailable disconnect actions', () => {
    renderProvider({
      featureFlags: flags({ github_sync_enabled: true }),
      organisationIntegrations: [
        makeIntegration('github', { status: 'disconnected' }),
        makeIntegration('github', { id: 'later-connected', status: 'connected' }),
      ],
    })

    expect(screen.getByText('Not connected')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Connect GitHub' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Connect' })).toBeEnabled()
    expect(screen.getByRole('button', { name: 'Disconnect GitHub' })).toBeDisabled()
  })

  it('disconnects a connected provider even when the mutation resolves false', async () => {
    const user = userEvent.setup()
    disconnectProviderIntegrationMock.mockResolvedValue(false)
    renderProvider({
      featureFlags: flags({ github_sync_enabled: true }),
      organisationIntegrations: [makeIntegration('github')],
    })

    await user.click(screen.getByRole('button', { name: 'Disconnect GitHub' }))
    expect(disconnectProviderIntegrationMock).toHaveBeenCalledWith({ organisationId, provider: 'github' })
    expect(toastSuccessMock).toHaveBeenCalledWith('GitHub disconnected')
  })

  it('allows retry for failed and null statuses but not processed, pending, or without access', async () => {
    const user = userEvent.setup()
    retryProviderSyncMock.mockResolvedValue(false)
    const syncs = [makeOutboundSync('processed'), makeOutboundSync('failed'), makeOutboundSync(null)]
    const { rerender } = renderProvider({ featureFlags: flags({ github_sync_enabled: true }), outboundProviderSyncs: syncs })

    const retryButtons = screen.getAllByRole('button', { name: 'Retry sync' })
    expect(retryButtons[0]).toBeDisabled()
    expect(retryButtons[1]).toBeEnabled()
    expect(retryButtons[2]).toBeEnabled()
    await user.click(retryButtons[2])
    expect(retryProviderSyncMock).toHaveBeenCalledWith({ organisationId, provider: 'github', syncId: 'outbound-null' })
    expect(toastSuccessMock).toHaveBeenCalledWith('Sync requeued')

    useRetryProviderSyncMock.mockReturnValue({ mutateAsync: retryProviderSyncMock, isPending: true })
    rerender(
      <ProviderIntegrationsSection
        organisationId={organisationId}
        featureFlags={flags({ github_sync_enabled: true })}
        canManageIntegrations
        organisationIntegrations={[]}
        githubRepositories={[]}
        githubRepositorySyncs={[]}
        slackProjectSyncs={[]}
        outboundProviderSyncs={syncs}
        projects={[makeProject()]}
      />,
    )
    expect(screen.getAllByRole('button', { name: 'Retry sync' }).every((button) => (button as HTMLButtonElement).disabled)).toBe(true)

    rerender(
      <ProviderIntegrationsSection
        organisationId={organisationId}
        featureFlags={flags({ github_sync_enabled: true })}
        canManageIntegrations={false}
        organisationIntegrations={[]}
        githubRepositories={[]}
        githubRepositorySyncs={[]}
        slackProjectSyncs={[]}
        outboundProviderSyncs={syncs}
        projects={[makeProject()]}
      />,
    )
    expect(screen.getAllByRole('button', { name: 'Retry sync' }).every((button) => (button as HTMLButtonElement).disabled)).toBe(true)
  })

  it('keeps provider forms disabled without integration access and exposes mapping rows for removal', async () => {
    const user = userEvent.setup()
    const { rerender } = renderProvider({
      featureFlags: flags({ github_sync_enabled: true, slack_sync_enabled: true }),
      canManageIntegrations: false,
      githubRepositories: [makeRepository()],
      slackProjectSyncs: [makeSlackSync()],
    })

    expect(screen.getByPlaceholderText('owner')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Link repository' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Link channel' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Remove GitHub repository' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Remove Slack channel' })).toBeDisabled()
    rerender(
      <ProviderIntegrationsSection
        organisationId={organisationId}
        featureFlags={flags({ github_sync_enabled: true, slack_sync_enabled: true })}
        canManageIntegrations
        organisationIntegrations={[]}
        githubRepositories={[makeRepository()]}
        githubRepositorySyncs={[]}
        slackProjectSyncs={[makeSlackSync()]}
        outboundProviderSyncs={[]}
        projects={[makeProject()]}
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Remove GitHub repository' }))
    await user.click(screen.getByRole('button', { name: 'Remove Slack channel' }))
    expect(deleteGitHubRepositoryMock).toHaveBeenCalledWith({ organisationId, repositoryId: 'repository-1' })
    expect(deleteSlackProjectSyncMock).toHaveBeenCalledWith({ organisationId, syncId: 'slack-sync-1' })
  })

  it('builds the path-only OAuth return URL and reports a rejected start', async () => {
    const user = userEvent.setup()
    window.history.pushState({}, '', '/settings?source=oauth#fragment')
    renderProvider({ featureFlags: flags({ github_sync_enabled: true }) })

    await user.click(screen.getByRole('button', { name: 'Connect GitHub' }))

    expect(startGitHubOAuthMock).toHaveBeenCalledWith({
      organisationId,
      returnTo: `${window.location.origin}/settings`,
    })
    expect(toastErrorMock).toHaveBeenCalledWith('OAuth unavailable')
    expect(window.location.search).toBe('?source=oauth')
    expect(window.location.hash).toBe('#fragment')
  })
})
