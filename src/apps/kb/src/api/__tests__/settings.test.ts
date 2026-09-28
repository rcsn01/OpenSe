import { describe, expect, it } from 'vitest'
import { createKbTestClient } from './kbTestClient'
import { createSettingsModule } from '../settings'

const ORG = 'org-1'

describe('settings concept: flags, roles, permissions, tokens', () => {
  it('fetch.featureFlags returns the single flags row', async () => {
    const client = createKbTestClient({
      tables: {
        feature_flags: [
          { organisation_id: ORG, github_sync_enabled: true, slack_sync_enabled: false, api_tokens_enabled: true, updated_at: null, updated_by: null },
        ],
      },
    })
    const settings = createSettingsModule(client)

    const flags = await settings.fetch.featureFlags(ORG)
    expect(flags).toMatchObject({ organisation_id: ORG, github_sync_enabled: true, api_tokens_enabled: true })
  })

  it('fetch.appPermissions hides hidden/deprecated rows and orders by sort_order', async () => {
    const client = createKbTestClient({
      tables: {
        app_permissions: [
          { code: 'second', label: 'Second', sort_order: 2, hidden: false, deprecated: false },
          { code: 'first', label: 'First', sort_order: 1, hidden: false, deprecated: false },
          { code: 'hidden-one', label: 'Hidden', sort_order: 0, hidden: true, deprecated: false },
          { code: 'old', label: 'Old', sort_order: 0, hidden: false, deprecated: true },
        ],
      },
    })
    const settings = createSettingsModule(client)

    const permissions = await settings.fetch.appPermissions()
    expect(permissions.map((permission) => permission.code)).toEqual(['first', 'second'])
  })

  it('fetch.roles scopes to org, orders by rank desc then name, flattens permission codes', async () => {
    const client = createKbTestClient({
      tables: {
        roles: [
          { id: 'r1', organisation_id: ORG, name: 'Admin', description: null, role_rank: 100, created_at: '2026-01-01', updated_at: null },
          { id: 'r2', organisation_id: ORG, name: 'Member', description: null, role_rank: 10, created_at: '2026-01-01', updated_at: null },
          { id: 'r3', organisation_id: 'org-2', name: 'Elsewhere', description: null, role_rank: 5, created_at: '2026-01-01', updated_at: null },
        ],
        role_permissions: [
          { id: 'rp1', role_id: 'r1', permission_code: 'app.admin' },
          { id: 'rp2', role_id: 'r1', permission_code: 'issues.create' },
          { id: 'rp3', role_id: 'r2', permission_code: 'issues.view' },
        ],
      },
    })
    const settings = createSettingsModule(client)

    const roles = await settings.fetch.roles(ORG)
    expect(roles.map((role) => role.id)).toEqual(['r1', 'r2'])
    expect(roles[0].permission_codes).toEqual(['app.admin', 'issues.create'])
    expect(roles[1].permission_codes).toEqual(['issues.view'])
  })

  it('setRolePermission inserts when enabled and hard-deletes when disabled', async () => {
    const client = createKbTestClient({
      tables: {
        role_permissions: [{ id: 'rp1', role_id: 'r1', permission_code: 'app.admin' }],
      },
    })
    const settings = createSettingsModule(client)

    await settings.mutations.setRolePermission({
      organisation_id: ORG,
      role_id: 'r1',
      permission_code: 'issues.create',
      enabled: true,
    })
    expect(client.tables.role_permissions).toHaveLength(2)

    await settings.mutations.setRolePermission({
      organisation_id: ORG,
      role_id: 'r1',
      permission_code: 'app.admin',
      enabled: false,
    })
    expect(client.tables.role_permissions.map((row) => row.permission_code)).toEqual(['issues.create'])
  })

  it('createApiToken trims the name; revokeApiToken stamps revoked_at', async () => {
    const client = createKbTestClient({
      tables: {
        api_tokens: [
          { id: 'token-1', organisation_id: ORG, profile_id: 'u1', name: 'CI', scopes: ['read'], revoked_at: null, created_at: '2026-01-01', updated_at: null },
        ],
      },
    })
    const settings = createSettingsModule(client)

    const token = await settings.mutations.createApiToken({
      organisation_id: ORG,
      profile_id: 'u1',
      name: '  Deployment key  ',
      token_hash: 'hash',
      scopes: ['write'],
      expires_at: '',
    })
    expect(token.name).toBe('Deployment key')
    expect(token.expires_at).toBeNull()

    const revoked = await settings.mutations.revokeApiToken({ organisationId: ORG, tokenId: 'token-1' })
    expect(revoked.revoked_at).toEqual(expect.any(String))
  })
})

describe('settings concept: webhooks and logs', () => {
  it('fetch.webhooks scopes to org, live rows, newest first', async () => {
    const client = createKbTestClient({
      tables: {
        webhooks: [
          { id: 'w1', organisation_id: ORG, name: 'Old', url: 'https://old', status: 'active', created_at: '2026-01-01', deleted_at: null },
          { id: 'w2', organisation_id: ORG, name: 'New', url: 'https://new', status: 'active', created_at: '2026-01-02', deleted_at: null },
          { id: 'w3', organisation_id: ORG, name: 'Deleted', url: 'https://x', status: 'active', created_at: '2026-01-03', deleted_at: '2026-01-04' },
          { id: 'w4', organisation_id: 'org-2', name: 'Elsewhere', url: 'https://y', status: 'active', created_at: '2026-01-05', deleted_at: null },
        ],
      },
    })
    const settings = createSettingsModule(client)

    const webhooks = await settings.fetch.webhooks(ORG)
    expect(webhooks.map((webhook) => webhook.id)).toEqual(['w2', 'w1'])
  })

  it('createWebhook builds the payload; deleteWebhook soft-deletes via the map (disabled)', async () => {
    const client = createKbTestClient({ tables: { webhooks: [] } })
    const settings = createSettingsModule(client)

    const webhook = await settings.mutations.createWebhook({
      organisation_id: ORG,
      name: '  CI Hook  ',
      url: '  https://ci.example  ',
      events: ['issue.created'],
      description_text: '  Fires on creates  ',
    })
    expect(webhook.name).toBe('CI Hook')
    expect(client.tables.webhooks[0]).toMatchObject({
      name: 'CI Hook',
      title: 'CI Hook',
      url: 'https://ci.example',
      status: 'active',
      description_text: 'Fires on creates',
      project_id: null,
      issue_id: null,
    })

    await settings.mutations.deleteWebhook({ organisationId: ORG, webhookId: webhook.id })
    expect(client.tables.webhooks[0]).toMatchObject({
      status: 'disabled',
      deleted_at: expect.any(String),
    })
  })

  it('fetch.webhookLogs embeds and normalizes the webhook, live rows, capped at 100', async () => {
    const client = createKbTestClient({
      tables: {
        webhooks: [{ id: 'w1', organisation_id: ORG, name: 'CI Hook', url: 'https://ci', status: 'active' }],
        webhook_logs: [
          { id: 'l1', organisation_id: ORG, webhook_id: 'w1', name: 'CI Hook', title: 'Delivered', status: 'delivered', created_at: '2026-01-01', deleted_at: null },
          { id: 'l2', organisation_id: ORG, webhook_id: 'w1', name: 'CI Hook', title: 'Deleted log', status: 'delivered', created_at: '2026-01-02', deleted_at: '2026-01-03' },
          { id: 'l3', organisation_id: 'org-2', webhook_id: 'w1', name: 'Other org', title: 'X', status: 'delivered', created_at: '2026-01-04', deleted_at: null },
        ],
      },
    })
    const settings = createSettingsModule(client)

    const logs = await settings.fetch.webhookLogs(ORG)
    expect(logs.map((log) => log.id)).toEqual(['l1'])
    expect(logs[0].webhook).toEqual({ id: 'w1', name: 'CI Hook', url: 'https://ci', status: 'active' })
  })
})

describe('settings concept: integrations, syncs, OAuth', () => {
  it('createGitHubRepository ensures the GitHub integration and builds the row', async () => {
    const client = createKbTestClient({ tables: { organisation_integrations: [], github_repositories: [] } })
    const settings = createSettingsModule(client)

    const repository = await settings.mutations.createGitHubRepository({
      organisation_id: ORG,
      project_id: 'p1',
      repository_owner: ' acme ',
      repository_name: ' app ',
      installation_id: '',
      default_branch: '',
    })
    expect(client.tables.github_repositories[0]).toMatchObject({
      name: 'acme/app',
      title: 'acme/app',
      status: 'active',
    })
    expect(repository.default_branch).toBe('main')
    expect(repository.installation_id).toBeNull()
    expect(client.tables.organisation_integrations).toHaveLength(1)
    expect(client.tables.organisation_integrations[0]).toMatchObject({
      organisation_id: ORG,
      provider: 'github',
      name: 'GitHub',
      status: 'connected',
    })
  })

  it('deleteGitHubRepository soft-deletes via the map (disabled)', async () => {
    const client = createKbTestClient({
      tables: {
        github_repositories: [
          { id: 'repo-1', organisation_id: ORG, repository_owner: 'acme', repository_name: 'app', status: 'active', deleted_at: null },
        ],
      },
    })
    const settings = createSettingsModule(client)

    await settings.mutations.deleteGitHubRepository({ organisationId: ORG, repositoryId: 'repo-1' })
    expect(client.tables.github_repositories[0]).toMatchObject({
      status: 'disabled',
      deleted_at: expect.any(String),
    })
  })

  it('slack syncs: create ensures the integration, inbound fetch filters, delete disables', async () => {
    const client = createKbTestClient({
      tables: {
        organisation_integrations: [],
        slack_project_syncs: [
          { id: 's1', organisation_id: ORG, project_id: 'p1', channel_id: 'C1', channel_name: 'general', sync_direction: 'inbound', status: 'active', created_at: '2026-01-01', deleted_at: null },
          { id: 's2', organisation_id: ORG, project_id: 'p1', channel_id: 'C2', channel_name: 'out', sync_direction: 'outbound', status: 'active', created_at: '2026-01-02', deleted_at: null },
          { id: 's3', organisation_id: ORG, project_id: 'p1', channel_id: 'C3', channel_name: 'gone', sync_direction: 'inbound', status: 'active', created_at: '2026-01-03', deleted_at: '2026-01-04' },
        ],
      },
    })
    const settings = createSettingsModule(client)

    const created = await settings.mutations.createSlackProjectSync({
      organisation_id: ORG,
      project_id: 'p1',
      channel_id: '  C9  ',
      channel_name: '  alerts  ',
    })
    expect(created.channel_id).toBe('C9')
    expect(client.tables.slack_project_syncs.find((row) => row.id === created.id)).toMatchObject({
      name: 'alerts',
      title: 'alerts',
    })
    expect(client.tables.organisation_integrations[0]).toMatchObject({ provider: 'slack', name: 'Slack' })

    const inbound = await settings.fetch.slackProjectSyncs(ORG)
    expect(inbound.map((sync) => sync.id)).toEqual(['s1'])

    await settings.mutations.deleteSlackProjectSync({ organisationId: ORG, syncId: 's1' })
    expect(client.tables.slack_project_syncs.find((row) => row.id === 's1')).toMatchObject({
      status: 'disabled',
      deleted_at: expect.any(String),
    })
  })

  it('fetch.outboundProviderSyncs merges github and slack outbound rows, newest first', async () => {
    const client = createKbTestClient({
      tables: {
        github_comment_syncs: [
          { id: 'g1', organisation_id: ORG, project_id: 'p1', issue_id: 'i1', comment_id: 'c1', github_repository_id: 'repo', sync_direction: 'outbound', title: 'Comment synced', status: 'failed', external_comment_url: 'https://gh/c1', attempt_count: 3, created_at: '2026-01-02', deleted_at: null },
          { id: 'g2', organisation_id: ORG, project_id: 'p1', issue_id: 'i1', comment_id: 'c2', github_repository_id: 'repo', sync_direction: 'inbound', title: 'Inbound', status: 'active', created_at: '2026-01-03', deleted_at: null },
        ],
        slack_project_syncs: [
          { id: 's1', organisation_id: ORG, project_id: 'p1', issue_id: 'i1', comment_id: 'c1', channel_id: 'C1', channel_name: 'alerts', sync_direction: 'outbound', status: 'pending', attempt_count: null, created_at: '2026-01-03T10:00:00Z', deleted_at: null },
        ],
      },
    })
    const settings = createSettingsModule(client)

    const outbound = await settings.fetch.outboundProviderSyncs(ORG)
    expect(outbound.map((row) => row.id)).toEqual(['s1', 'g1'])
    expect(outbound[0]).toMatchObject({ provider: 'slack', target: 'alerts', attempt_count: 0, title: 'alerts' })
    expect(outbound[1]).toMatchObject({ provider: 'github', target: 'https://gh/c1', attempt_count: 3 })
  })

  it('retryProviderSync targets the provider table and reports whether a row matched', async () => {
    const client = createKbTestClient({
      tables: {
        github_comment_syncs: [
          { id: 'g1', organisation_id: ORG, sync_direction: 'outbound', status: 'failed', attempt_count: 3, next_retry_at: '2026-02-01', processed_at: null, last_error_text: 'boom', deleted_at: null },
        ],
        slack_project_syncs: [
          { id: 's1', organisation_id: ORG, sync_direction: 'outbound', status: 'failed', attempt_count: 1, deleted_at: null },
        ],
      },
    })
    const settings = createSettingsModule(client)

    const retried = await settings.mutations.retryProviderSync({
      organisationId: ORG,
      provider: 'github',
      syncId: 'g1',
    })
    expect(retried).toBe(true)
    expect(client.tables.github_comment_syncs[0]).toMatchObject({
      status: 'retrying',
      attempt_count: 0,
      next_retry_at: null,
      last_error_text: null,
    })

    const slackRetried = await settings.mutations.retryProviderSync({
      organisationId: ORG,
      provider: 'slack',
      syncId: 's1',
    })
    expect(slackRetried).toBe(true)
    expect(client.tables.slack_project_syncs[0].status).toBe('retrying')

    const missing = await settings.mutations.retryProviderSync({
      organisationId: ORG,
      provider: 'slack',
      syncId: 'nope',
    })
    expect(missing).toBe(false)
  })

  it('disconnectProviderIntegration flips the live integration and reports the match', async () => {
    const client = createKbTestClient({
      tables: {
        organisation_integrations: [
          { id: 'int1', organisation_id: ORG, provider: 'github', name: 'GitHub', status: 'connected', deleted_at: null },
          { id: 'int2', organisation_id: ORG, provider: 'slack', name: 'Slack', status: 'connected', deleted_at: '2026-01-01' },
        ],
      },
    })
    const settings = createSettingsModule(client)

    const disconnected = await settings.mutations.disconnectProviderIntegration({
      organisationId: ORG,
      provider: 'github',
    })
    expect(disconnected).toBe(true)
    expect(client.tables.organisation_integrations[0].status).toBe('disconnected')

    const dead = await settings.mutations.disconnectProviderIntegration({
      organisationId: ORG,
      provider: 'slack',
    })
    expect(dead).toBe(false)
  })

  it('OAuth starts through the edge functions and fails without a URL', async () => {
    const client = createKbTestClient({
      functions: {
        'open-kb-github-oauth': (args) => ({
          data: { url: `https://github.com/login?org=${(args?.body as { organisationId: string }).organisationId}` },
          error: null,
        }),
        'open-kb-slack-oauth': () => ({ data: {}, error: null }),
      },
    })
    const settings = createSettingsModule(client)

    const url = await settings.mutations.startGitHubOAuth({ organisationId: ORG, returnTo: '/settings' })
    expect(url).toContain('org=org-1')

    await expect(
      settings.mutations.startSlackOAuth({ organisationId: ORG, returnTo: '/settings' }),
    ).rejects.toThrow('Slack OAuth did not return an authorization URL')
  })

  it('invalidates return exactly the arrays the hooks invalidated before the migration', () => {
    const client = createKbTestClient()
    const settings = createSettingsModule(client)

    expect(settings.invalidates.updateFeatureFlags()).toEqual([])

    expect(
      settings.invalidates.setRolePermission({ organisation_id: ORG, role_id: 'r1', permission_code: 'app.admin', enabled: true }),
    ).toEqual([
      ['open-kb', 'settings', ORG, 'roles'],
      ['open-kb', 'permissions', ORG],
    ])

    expect(settings.invalidates.deleteWebhook({ organisationId: ORG, webhookId: 'w1' })).toEqual([
      ['open-kb', 'settings', ORG, 'webhooks'],
      ['open-kb', 'settings', ORG, 'webhook-logs'],
    ])

    expect(settings.invalidates.retryProviderSync({ organisationId: ORG, provider: 'github', syncId: 'g1' })).toEqual([
      ['open-kb', 'settings', ORG, 'outbound-provider-syncs'],
      ['open-kb', 'settings', ORG, 'github-repository-syncs'],
      ['open-kb', 'settings', ORG, 'slack-project-syncs'],
    ])

    expect(settings.invalidates.disconnectProviderIntegration({ organisationId: ORG, provider: 'github' })).toEqual([
      ['open-kb', 'settings', ORG, 'organisation-integrations'],
      ['open-kb', 'settings', ORG, 'github-repositories'],
      ['open-kb', 'settings', ORG, 'github-repository-syncs'],
      ['open-kb', 'settings', ORG, 'slack-project-syncs'],
      ['open-kb', 'settings', ORG, 'outbound-provider-syncs'],
    ])

    expect(settings.invalidates.startGitHubOAuth()).toEqual([])
    expect(settings.invalidates.startSlackOAuth()).toEqual([])
  })
})