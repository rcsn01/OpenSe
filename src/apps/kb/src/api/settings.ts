// Settings (tables feature_flags / app_permissions / roles / role_permissions /
// api_tokens / webhooks / webhook_logs / organisation_integrations /
// github_repositories / github_repository_syncs / github_comment_syncs /
// slack_project_syncs) — one concept module, 26 entries (plan §3.7 recipe).
import type { KbClient } from './client'
import { liveRows, normalizeSingle, scoped, softDelete, unwrap } from './runtime'
import { settingsKeys } from './settings/kbKeys'
import { permissionsKeys } from './permissions/kbKeys'
import type {
  AppPermission,
  FeatureFlagUpdateInput,
  FeatureFlags,
  OpenKbApiToken,
  OpenKbApiTokenInput,
  OpenKbGitHubRepository,
  OpenKbGitHubRepositoryInput,
  OpenKbGitHubRepositorySync,
  OpenKbOrganisationIntegration,
  OpenKbProviderDisconnectInput,
  OpenKbOutboundProviderSync,
  OpenKbProviderSyncRetryInput,
  OpenKbSlackProjectSync,
  OpenKbSlackProjectSyncInput,
  OpenKbWebhook,
  OpenKbWebhookInput,
  OpenKbWebhookLog,
  OpenKbWebhookUpdateInput,
  OpenKbRole,
  RolePermissionInput,
} from '../types'

type RoleRow = Omit<OpenKbRole, 'permission_codes'> & {
  role_permissions: Array<{ permission_code: string }> | null
}

const API_TOKEN_SELECT = 'id, organisation_id, profile_id, name, scopes, expires_at, last_used_at, revoked_at, created_at, updated_at'
const WEBHOOK_SELECT = 'id, organisation_id, name, url, events, status, description_text, created_at, updated_at, deleted_at'
const ORGANISATION_INTEGRATION_SELECT = 'id, organisation_id, integration_id, provider, name, status, external_account_id, scopes, expires_at, created_at, updated_at, deleted_at'
const GITHUB_REPOSITORY_SELECT = 'id, organisation_id, project_id, organisation_integration_id, repository_owner, repository_name, installation_id, default_branch, status, payload, created_at, updated_at, deleted_at'
const GITHUB_REPOSITORY_SYNC_SELECT = 'id, organisation_id, project_id, github_repository_id, sync_type, name, title, status, external_id, attempt_count, next_retry_at, processed_at, last_error_text, created_at, updated_at, deleted_at'
const GITHUB_OUTBOUND_COMMENT_SYNC_SELECT = 'id, organisation_id, project_id, issue_id, comment_id, github_repository_id, title, status, external_id, external_comment_url, attempt_count, next_retry_at, processed_at, last_error_text, payload, created_at, updated_at, deleted_at'
const SLACK_PROJECT_SYNC_SELECT = 'id, organisation_id, project_id, issue_id, comment_id, organisation_integration_id, channel_id, channel_name, sync_direction, status, external_id, attempt_count, next_retry_at, processed_at, last_error_text, payload, created_at, updated_at, deleted_at'
const WEBHOOK_LOG_SELECT = `
  id,
  organisation_id,
  project_id,
  webhook_id,
  name,
  title,
  status,
  external_id,
  http_status,
  attempt_count,
  delivered_at,
  next_retry_at,
  payload,
  metadata,
  created_at,
  updated_at,
  deleted_at,
  webhook:webhooks(id, name, url, status)
`

export const createSettingsModule = (client: KbClient) => {
  const ensureOrganisationIntegration = async (
    organisationId: string,
    provider: 'github' | 'slack',
  ): Promise<OpenKbOrganisationIntegration> => {
    const existing = await fetch.organisationIntegrations(organisationId)
    const current = existing.find((integration) => integration.provider === provider)
    if (current) return current

    const row = await unwrap(
      client
        .from('organisation_integrations')
        .insert({
          organisation_id: organisationId,
          provider,
          name: provider === 'github' ? 'GitHub' : 'Slack',
          title: provider === 'github' ? 'GitHub' : 'Slack',
          status: 'connected',
          scopes: [],
          project_id: null,
          issue_id: null,
        })
        .select(ORGANISATION_INTEGRATION_SELECT)
        .single(),
    )
    return row as OpenKbOrganisationIntegration
  }

  const fetch = {
    featureFlags: async (organisationId: string): Promise<FeatureFlags> => {
      const row = await unwrap(
        client
          .from('feature_flags')
          .select('organisation_id, github_sync_enabled, slack_sync_enabled, api_tokens_enabled, updated_at, updated_by')
          .eq('organisation_id', organisationId)
          .single(),
      )
      return row as FeatureFlags
    },
    appPermissions: async (): Promise<AppPermission[]> => {
      const rows = await unwrap(
        client
          .from('app_permissions')
          .select('code, description, page_key, action_key, label, sort_order, hidden, deprecated')
          .eq('hidden', false)
          .eq('deprecated', false)
          .order('sort_order', { ascending: true }),
      )
      return (rows ?? []) as AppPermission[]
    },
    roles: async (organisationId: string): Promise<OpenKbRole[]> => {
      const rows = (await unwrap(
        scoped(
          client.from('roles').select('id, organisation_id, name, description, role_rank, created_at, updated_at, role_permissions(permission_code)'),
          organisationId,
        )
          .order('role_rank', { ascending: false })
          .order('name', { ascending: true }),
      )) as unknown as RoleRow[]
      return rows.map((role) => ({
        ...role,
        permission_codes: (role.role_permissions ?? []).map((permission) => permission.permission_code),
      }))
    },
    apiTokens: async (organisationId: string): Promise<OpenKbApiToken[]> => {
      const rows = await unwrap(
        scoped(client.from('api_tokens').select(API_TOKEN_SELECT), organisationId).order('created_at', {
          ascending: false,
        }),
      )
      return (rows ?? []) as OpenKbApiToken[]
    },
    webhooks: async (organisationId: string): Promise<OpenKbWebhook[]> => {
      const rows = await unwrap(
        liveRows(scoped(client.from('webhooks').select(WEBHOOK_SELECT), organisationId)).order('created_at', {
          ascending: false,
        }),
      )
      return (rows ?? []) as OpenKbWebhook[]
    },
    webhookLogs: async (organisationId: string): Promise<OpenKbWebhookLog[]> => {
      const rows = (await unwrap(
        liveRows(scoped(client.from('webhook_logs').select(WEBHOOK_LOG_SELECT), organisationId))
          .order('created_at', { ascending: false })
          .limit(100),
      )) as Array<OpenKbWebhookLog & { webhook: OpenKbWebhookLog['webhook'] | OpenKbWebhookLog['webhook'][] }>
      return rows.map((row) => ({ ...row, webhook: normalizeSingle(row.webhook) }))
    },
    organisationIntegrations: async (organisationId: string): Promise<OpenKbOrganisationIntegration[]> => {
      const rows = await unwrap(
        liveRows(
          scoped(client.from('organisation_integrations').select(ORGANISATION_INTEGRATION_SELECT), organisationId),
        ).order('created_at', { ascending: false }),
      )
      return (rows ?? []) as OpenKbOrganisationIntegration[]
    },
    githubRepositories: async (organisationId: string): Promise<OpenKbGitHubRepository[]> => {
      const rows = await unwrap(
        liveRows(scoped(client.from('github_repositories').select(GITHUB_REPOSITORY_SELECT), organisationId)).order(
          'created_at',
          { ascending: false },
        ),
      )
      return (rows ?? []) as OpenKbGitHubRepository[]
    },
    githubRepositorySyncs: async (organisationId: string): Promise<OpenKbGitHubRepositorySync[]> => {
      const rows = await unwrap(
        liveRows(scoped(client.from('github_repository_syncs').select(GITHUB_REPOSITORY_SYNC_SELECT), organisationId))
          .order('created_at', { ascending: false })
          .limit(100),
      )
      return (rows ?? []) as OpenKbGitHubRepositorySync[]
    },
    slackProjectSyncs: async (organisationId: string): Promise<OpenKbSlackProjectSync[]> => {
      const rows = await unwrap(
        liveRows(
          scoped(client.from('slack_project_syncs').select(SLACK_PROJECT_SYNC_SELECT), organisationId).eq(
            'sync_direction',
            'inbound',
          ),
        ).order('created_at', { ascending: false }),
      )
      return (rows ?? []) as OpenKbSlackProjectSync[]
    },
    outboundProviderSyncs: async (organisationId: string): Promise<OpenKbOutboundProviderSync[]> => {
      const [githubResult, slackResult] = await Promise.all([
        unwrap(
          liveRows(
            scoped(client.from('github_comment_syncs').select(GITHUB_OUTBOUND_COMMENT_SYNC_SELECT), organisationId).eq(
              'sync_direction',
              'outbound',
            ),
          )
            .order('created_at', { ascending: false })
            .limit(50),
        ),
        unwrap(
          liveRows(
            scoped(client.from('slack_project_syncs').select(SLACK_PROJECT_SYNC_SELECT), organisationId).eq(
              'sync_direction',
              'outbound',
            ),
          )
            .order('created_at', { ascending: false })
            .limit(50),
        ),
      ])

      const githubRows = ((githubResult ?? []) as Array<{
        id: string
        organisation_id: string
        project_id: string | null
        issue_id: string | null
        comment_id: string | null
        github_repository_id: string | null
        title: string | null
        status: string | null
        external_id: string | null
        external_comment_url: string | null
        attempt_count: number | null
        next_retry_at: string | null
        processed_at: string | null
        last_error_text: string | null
        payload: Record<string, unknown> | null
        created_at: string
        updated_at: string | null
        deleted_at: string | null
      }>).map((row): OpenKbOutboundProviderSync => ({
        id: row.id,
        provider: 'github',
        organisation_id: row.organisation_id,
        project_id: row.project_id,
        issue_id: row.issue_id,
        comment_id: row.comment_id,
        title: row.title,
        status: row.status,
        external_id: row.external_id,
        attempt_count: row.attempt_count ?? 0,
        next_retry_at: row.next_retry_at,
        processed_at: row.processed_at,
        last_error_text: row.last_error_text,
        target: row.external_comment_url ?? row.github_repository_id,
        payload: row.payload ?? {},
        created_at: row.created_at,
        updated_at: row.updated_at,
        deleted_at: row.deleted_at,
      }))

      const slackRows = ((slackResult ?? []) as OpenKbSlackProjectSync[]).map((row): OpenKbOutboundProviderSync => ({
        id: row.id,
        provider: 'slack',
        organisation_id: row.organisation_id,
        project_id: row.project_id,
        issue_id: row.issue_id ?? null,
        comment_id: row.comment_id ?? null,
        title: row.channel_name || row.channel_id || 'Slack message',
        status: row.status,
        external_id: row.external_id,
        attempt_count: row.attempt_count ?? 0,
        next_retry_at: row.next_retry_at ?? null,
        processed_at: row.processed_at ?? null,
        last_error_text: row.last_error_text ?? null,
        target: row.channel_name || row.channel_id,
        payload: row.payload ?? {},
        created_at: row.created_at,
        updated_at: row.updated_at,
        deleted_at: row.deleted_at,
      }))

      return [...githubRows, ...slackRows]
        .sort((left, right) => new Date(right.created_at).getTime() - new Date(left.created_at).getTime())
        .slice(0, 100)
    },
  }

  const mutations = {
    updateFeatureFlags: async ({ organisation_id, ...input }: FeatureFlagUpdateInput): Promise<FeatureFlags> => {
      const row = await unwrap(
        client
          .from('feature_flags')
          .update(input)
          .eq('organisation_id', organisation_id)
          .select('organisation_id, github_sync_enabled, slack_sync_enabled, api_tokens_enabled, updated_at, updated_by')
          .single(),
      )
      return row as FeatureFlags
    },
    setRolePermission: async ({ role_id, permission_code, enabled }: RolePermissionInput) => {
      if (enabled) {
        const { error } = await client.from('role_permissions').insert({ role_id, permission_code })

        if (error) throw error
        return
      }

      const { error } = await client
        .from('role_permissions')
        .delete()
        .eq('role_id', role_id)
        .eq('permission_code', permission_code)

      if (error) throw error
    },
    createApiToken: async (input: OpenKbApiTokenInput): Promise<OpenKbApiToken> => {
      const row = await unwrap(
        client
          .from('api_tokens')
          .insert({
            organisation_id: input.organisation_id,
            profile_id: input.profile_id,
            name: input.name.trim(),
            token_hash: input.token_hash,
            scopes: input.scopes,
            expires_at: input.expires_at || null,
          })
          .select(API_TOKEN_SELECT)
          .single(),
      )
      return row as OpenKbApiToken
    },
    revokeApiToken: async ({
      organisationId,
      tokenId,
    }: {
      organisationId: string
      tokenId: string
    }): Promise<OpenKbApiToken> => {
      const row = await unwrap(
        client
          .from('api_tokens')
          .update({ revoked_at: new Date().toISOString() })
          .eq('organisation_id', organisationId)
          .eq('id', tokenId)
          .select(API_TOKEN_SELECT)
          .single(),
      )
      return row as OpenKbApiToken
    },
    createWebhook: async (input: OpenKbWebhookInput): Promise<OpenKbWebhook> => {
      const row = await unwrap(
        client
          .from('webhooks')
          .insert({
            organisation_id: input.organisation_id,
            name: input.name.trim(),
            title: input.name.trim(),
            url: input.url.trim(),
            events: input.events,
            status: input.status ?? 'active',
            description_text: input.description_text?.trim() || null,
            secret_hash: input.secret_hash || null,
            project_id: null,
            issue_id: null,
          })
          .select(WEBHOOK_SELECT)
          .single(),
      )
      return row as OpenKbWebhook
    },
    updateWebhook: async ({
      id,
      organisation_id,
      ...input
    }: OpenKbWebhookUpdateInput): Promise<OpenKbWebhook> => {
      const row = await unwrap(
        client
          .from('webhooks')
          .update({
            ...input,
            name: input.name?.trim(),
            title: input.name?.trim(),
            url: input.url?.trim(),
            description_text: input.description_text?.trim() || input.description_text,
            project_id: null,
            issue_id: null,
          })
          .eq('organisation_id', organisation_id)
          .eq('id', id)
          .select(WEBHOOK_SELECT)
          .single(),
      )
      return row as OpenKbWebhook
    },
    deleteWebhook: ({ organisationId, webhookId }: { organisationId: string; webhookId: string }) =>
      softDelete(client, 'webhooks', organisationId, webhookId),
    createGitHubRepository: async (input: OpenKbGitHubRepositoryInput): Promise<OpenKbGitHubRepository> => {
      const integration = await ensureOrganisationIntegration(input.organisation_id, 'github')
      const row = await unwrap(
        client
          .from('github_repositories')
          .insert({
            organisation_id: input.organisation_id,
            project_id: input.project_id || null,
            organisation_integration_id: integration.id,
            repository_owner: input.repository_owner.trim(),
            repository_name: input.repository_name.trim(),
            installation_id: input.installation_id?.trim() || null,
            default_branch: input.default_branch?.trim() || 'main',
            name: `${input.repository_owner.trim()}/${input.repository_name.trim()}`,
            title: `${input.repository_owner.trim()}/${input.repository_name.trim()}`,
            status: 'active',
            issue_id: null,
          })
          .select(GITHUB_REPOSITORY_SELECT)
          .single(),
      )
      return row as OpenKbGitHubRepository
    },
    deleteGitHubRepository: ({ organisationId, repositoryId }: { organisationId: string; repositoryId: string }) =>
      softDelete(client, 'github_repositories', organisationId, repositoryId),
    createSlackProjectSync: async (input: OpenKbSlackProjectSyncInput): Promise<OpenKbSlackProjectSync> => {
      const integration = await ensureOrganisationIntegration(input.organisation_id, 'slack')
      const row = await unwrap(
        client
          .from('slack_project_syncs')
          .insert({
            organisation_id: input.organisation_id,
            project_id: input.project_id,
            organisation_integration_id: integration.id,
            channel_id: input.channel_id.trim(),
            channel_name: input.channel_name?.trim() || null,
            name: input.channel_name?.trim() || input.channel_id.trim(),
            title: input.channel_name?.trim() || input.channel_id.trim(),
            status: 'active',
            issue_id: null,
          })
          .select(SLACK_PROJECT_SYNC_SELECT)
          .single(),
      )
      return row as OpenKbSlackProjectSync
    },
    deleteSlackProjectSync: ({ organisationId, syncId }: { organisationId: string; syncId: string }) =>
      softDelete(client, 'slack_project_syncs', organisationId, syncId),
    retryProviderSync: async ({ organisationId, provider, syncId }: OpenKbProviderSyncRetryInput) => {
      const tableName = provider === 'github' ? 'github_comment_syncs' : 'slack_project_syncs'
      const { data, error } = await client
        .from(tableName)
        .update({
          status: 'retrying',
          attempt_count: 0,
          next_retry_at: null,
          processed_at: null,
          last_error_text: null,
          updated_at: new Date().toISOString(),
        })
        .eq('id', syncId)
        .eq('organisation_id', organisationId)
        .eq('sync_direction', 'outbound')
        .is('deleted_at', null)
        .select('id')
        .maybeSingle()

      if (error) throw error

      return Boolean(data?.id)
    },
    disconnectProviderIntegration: async ({ organisationId, provider }: OpenKbProviderDisconnectInput) => {
      const { data, error } = await client
        .from('organisation_integrations')
        .update({ status: 'disconnected' })
        .eq('organisation_id', organisationId)
        .eq('provider', provider)
        .is('deleted_at', null)
        .select('id')
        .maybeSingle()

      if (error) throw error

      return Boolean(data?.id)
    },
    startGitHubOAuth: async ({ organisationId, returnTo }: { organisationId: string; returnTo: string }) => {
      const { data, error } = await client.functions.invoke<{ url: string }>('open-kb-github-oauth', {
        body: { organisationId, returnTo },
      })

      if (error) throw error
      if (!data?.url) throw new Error('GitHub OAuth did not return an authorization URL')
      return data.url
    },
    startSlackOAuth: async ({ organisationId, returnTo }: { organisationId: string; returnTo: string }) => {
      const { data, error } = await client.functions.invoke<{ url: string }>('open-kb-slack-oauth', {
        body: { organisationId, returnTo },
      })

      if (error) throw error
      if (!data?.url) throw new Error('Slack OAuth did not return an authorization URL')
      return data.url
    },
  }

  const invalidates = {
    updateFeatureFlags: () => [],
    setRolePermission: (input: RolePermissionInput) => [
      settingsKeys.roles(input.organisation_id),
      permissionsKeys.all(input.organisation_id),
    ],
    createApiToken: (input: OpenKbApiTokenInput) => [settingsKeys.apiTokens(input.organisation_id)],
    revokeApiToken: (input: { organisationId: string; tokenId: string }) => [
      settingsKeys.apiTokens(input.organisationId),
    ],
    createWebhook: (input: OpenKbWebhookInput) => [settingsKeys.webhooks(input.organisation_id)],
    updateWebhook: (input: OpenKbWebhookUpdateInput) => [settingsKeys.webhooks(input.organisation_id)],
    deleteWebhook: (input: { organisationId: string; webhookId: string }) => [
      settingsKeys.webhooks(input.organisationId),
      settingsKeys.webhookLogs(input.organisationId),
    ],
    createGitHubRepository: (input: OpenKbGitHubRepositoryInput) => [
      settingsKeys.organisationIntegrations(input.organisation_id),
      settingsKeys.githubRepositories(input.organisation_id),
    ],
    deleteGitHubRepository: (input: { organisationId: string; repositoryId: string }) => [
      settingsKeys.githubRepositories(input.organisationId),
      settingsKeys.githubRepositorySyncs(input.organisationId),
    ],
    createSlackProjectSync: (input: OpenKbSlackProjectSyncInput) => [
      settingsKeys.organisationIntegrations(input.organisation_id),
      settingsKeys.slackProjectSyncs(input.organisation_id),
    ],
    deleteSlackProjectSync: (input: { organisationId: string; syncId: string }) => [
      settingsKeys.slackProjectSyncs(input.organisationId),
    ],
    retryProviderSync: (input: OpenKbProviderSyncRetryInput) => [
      settingsKeys.outboundProviderSyncs(input.organisationId),
      settingsKeys.githubRepositorySyncs(input.organisationId),
      settingsKeys.slackProjectSyncs(input.organisationId),
    ],
    disconnectProviderIntegration: (input: OpenKbProviderDisconnectInput) => [
      settingsKeys.organisationIntegrations(input.organisationId),
      settingsKeys.githubRepositories(input.organisationId),
      settingsKeys.githubRepositorySyncs(input.organisationId),
      settingsKeys.slackProjectSyncs(input.organisationId),
      settingsKeys.outboundProviderSyncs(input.organisationId),
    ],
    startGitHubOAuth: () => [],
    startSlackOAuth: () => [],
  }

  return { fetch, mutations, invalidates }
}