import { describe, expect, it } from 'vitest'
import { settingsKeys } from '../settings/kbKeys'

// The key arrays are the cache identity: moving the factory out of the hook file must
// not reshape a single array. Every factory takes nullable ids, and callers rely on that.
describe('settingsKeys', () => {
  it('keeps every key array identical, including the static permissions key', () => {
    expect(settingsKeys.featureFlags('org-1')).toEqual(['open-kb', 'settings', 'org-1', 'feature-flags'])
    expect(settingsKeys.featureFlags(null)).toEqual(['open-kb', 'settings', null, 'feature-flags'])

    expect(settingsKeys.permissions).toEqual(['open-kb', 'settings', 'app-permissions'])

    expect(settingsKeys.roles('org-1')).toEqual(['open-kb', 'settings', 'org-1', 'roles'])
    expect(settingsKeys.apiTokens('org-1')).toEqual(['open-kb', 'settings', 'org-1', 'api-tokens'])
    expect(settingsKeys.webhooks('org-1')).toEqual(['open-kb', 'settings', 'org-1', 'webhooks'])
    expect(settingsKeys.webhookLogs('org-1')).toEqual(['open-kb', 'settings', 'org-1', 'webhook-logs'])
    expect(settingsKeys.organisationIntegrations('org-1')).toEqual([
      'open-kb',
      'settings',
      'org-1',
      'organisation-integrations',
    ])
    expect(settingsKeys.githubRepositories('org-1')).toEqual(['open-kb', 'settings', 'org-1', 'github-repositories'])
    expect(settingsKeys.githubRepositorySyncs('org-1')).toEqual([
      'open-kb',
      'settings',
      'org-1',
      'github-repository-syncs',
    ])
    expect(settingsKeys.slackProjectSyncs('org-1')).toEqual(['open-kb', 'settings', 'org-1', 'slack-project-syncs'])
    expect(settingsKeys.outboundProviderSyncs('org-1')).toEqual([
      'open-kb',
      'settings',
      'org-1',
      'outbound-provider-syncs',
    ])

    expect(settingsKeys.roles(null)).toEqual(['open-kb', 'settings', null, 'roles'])
  })
})