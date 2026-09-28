import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { kbClient } from '../../api/client'
import { createSettingsModule } from '../../api/settings'
import { settingsKeys } from '../../api/settings/kbKeys'
import { bindMutation } from './bindings'
import type { FeatureFlagUpdateInput } from '../../types'

const settingsModule = createSettingsModule(kbClient)

// Hand-rolled queries: one-argument (and the global permissions) fetchers —
// bindQuery demands positional (organisation, id) pairs.
export const useFeatureFlags = (organisationId: string | null) =>
  useQuery({
    queryKey: settingsKeys.featureFlags(organisationId),
    queryFn: () => settingsModule.fetch.featureFlags(organisationId ?? ''),
    enabled: Boolean(organisationId),
  })

export const useAppPermissions = () =>
  useQuery({
    queryKey: settingsKeys.permissions,
    queryFn: () => settingsModule.fetch.appPermissions(),
    staleTime: 300_000,
  })

export const useRoles = (organisationId: string | null) =>
  useQuery({
    queryKey: settingsKeys.roles(organisationId),
    queryFn: () => settingsModule.fetch.roles(organisationId ?? ''),
    enabled: Boolean(organisationId),
  })

export const useApiTokens = (organisationId: string | null, enabled: boolean) =>
  useQuery({
    queryKey: settingsKeys.apiTokens(organisationId),
    queryFn: () => settingsModule.fetch.apiTokens(organisationId ?? ''),
    enabled: Boolean(organisationId && enabled),
  })

export const useWebhooks = (organisationId: string | null, enabled = true) =>
  useQuery({
    queryKey: settingsKeys.webhooks(organisationId),
    queryFn: () => settingsModule.fetch.webhooks(organisationId ?? ''),
    enabled: Boolean(organisationId && enabled),
  })

export const useWebhookLogs = (organisationId: string | null, enabled = true) =>
  useQuery({
    queryKey: settingsKeys.webhookLogs(organisationId),
    queryFn: () => settingsModule.fetch.webhookLogs(organisationId ?? ''),
    enabled: Boolean(organisationId && enabled),
  })

export const useOrganisationIntegrations = (organisationId: string | null, enabled: boolean) =>
  useQuery({
    queryKey: settingsKeys.organisationIntegrations(organisationId),
    queryFn: () => settingsModule.fetch.organisationIntegrations(organisationId ?? ''),
    enabled: Boolean(organisationId && enabled),
  })

export const useGitHubRepositories = (organisationId: string | null, enabled: boolean) =>
  useQuery({
    queryKey: settingsKeys.githubRepositories(organisationId),
    queryFn: () => settingsModule.fetch.githubRepositories(organisationId ?? ''),
    enabled: Boolean(organisationId && enabled),
  })

export const useGitHubRepositorySyncs = (organisationId: string | null, enabled: boolean) =>
  useQuery({
    queryKey: settingsKeys.githubRepositorySyncs(organisationId),
    queryFn: () => settingsModule.fetch.githubRepositorySyncs(organisationId ?? ''),
    enabled: Boolean(organisationId && enabled),
  })

export const useSlackProjectSyncs = (organisationId: string | null, enabled: boolean) =>
  useQuery({
    queryKey: settingsKeys.slackProjectSyncs(organisationId),
    queryFn: () => settingsModule.fetch.slackProjectSyncs(organisationId ?? ''),
    enabled: Boolean(organisationId && enabled),
  })

export const useOutboundProviderSyncs = (organisationId: string | null, enabled: boolean) =>
  useQuery({
    queryKey: settingsKeys.outboundProviderSyncs(organisationId),
    queryFn: () => settingsModule.fetch.outboundProviderSyncs(organisationId ?? ''),
    enabled: Boolean(organisationId && enabled),
  })

// The flags update writes the feature-flags cache; it keeps the hand-rolled
// onSuccess (the issue.ts pattern). It invalidates nothing.
export const useUpdateFeatureFlags = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: FeatureFlagUpdateInput) => settingsModule.mutations.updateFeatureFlags(input),
    onSuccess: async (flags, input) => {
      queryClient.setQueryData(settingsKeys.featureFlags(input.organisation_id), flags)
    },
  })
}

export const useSetRolePermission = bindMutation(settingsModule, 'setRolePermission')
export const useCreateApiToken = bindMutation(settingsModule, 'createApiToken')
export const useRevokeApiToken = bindMutation(settingsModule, 'revokeApiToken')
export const useCreateWebhook = bindMutation(settingsModule, 'createWebhook')
export const useUpdateWebhook = bindMutation(settingsModule, 'updateWebhook')
export const useDeleteWebhook = bindMutation(settingsModule, 'deleteWebhook')
export const useCreateGitHubRepository = bindMutation(settingsModule, 'createGitHubRepository')
export const useDeleteGitHubRepository = bindMutation(settingsModule, 'deleteGitHubRepository')
export const useCreateSlackProjectSync = bindMutation(settingsModule, 'createSlackProjectSync')
export const useDeleteSlackProjectSync = bindMutation(settingsModule, 'deleteSlackProjectSync')
export const useRetryProviderSync = bindMutation(settingsModule, 'retryProviderSync')
export const useDisconnectProviderIntegration = bindMutation(settingsModule, 'disconnectProviderIntegration')
export const useStartGitHubOAuth = bindMutation(settingsModule, 'startGitHubOAuth')
export const useStartSlackOAuth = bindMutation(settingsModule, 'startSlackOAuth')