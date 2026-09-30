import { Badge } from '@repo/ui'
import { SlidersHorizontal } from 'lucide-react'
import { toast } from 'sonner'
import { useUpdateFeatureFlags } from '../../hooks/queries/useSettings'
import type { FeatureFlags } from '../../types'
import { featureFlagItems } from '../../lib/settingsUtils'

type FeatureFlagKey = keyof Pick<FeatureFlags, 'github_sync_enabled' | 'slack_sync_enabled' | 'api_tokens_enabled'>

type FeatureFlagsSectionProps = {
  organisationId: string | null
  featureFlags: FeatureFlags | undefined
  canManageIntegrations: boolean
}

export const FeatureFlagsSection = ({
  organisationId,
  featureFlags,
  canManageIntegrations,
}: FeatureFlagsSectionProps) => {
  const updateFeatureFlags = useUpdateFeatureFlags()

  const handleChange = async (key: FeatureFlagKey, enabled: boolean) => {
    if (!organisationId || !featureFlags) return

    try {
      await updateFeatureFlags.mutateAsync({
        organisation_id: organisationId,
        [key]: enabled,
      })
      toast.success('Feature flag updated')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update feature flag')
    }
  }

  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)]">
      <div className="flex min-h-12 items-center gap-2 border-b border-[var(--color-border)] px-4 py-3">
        <SlidersHorizontal className="h-4 w-4 text-[var(--color-muted-foreground)]" />
        <h2 className="text-sm font-semibold">Feature flags</h2>
      </div>
      <div className="grid gap-3 p-4 lg:grid-cols-3">
        {featureFlagItems.map((item) => {
          const enabled = Boolean(featureFlags?.[item.key])
          return (
            <label key={item.key} className="flex min-h-32 cursor-pointer flex-col justify-between rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-background)] p-4">
              <span>
                <span className="flex items-center justify-between gap-3">
                  <span className="font-medium">{item.label}</span>
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[var(--color-primary)]"
                    checked={enabled}
                    disabled={!canManageIntegrations || updateFeatureFlags.isPending}
                    onChange={(event) => void handleChange(item.key, event.target.checked)}
                  />
                </span>
                <span className="mt-2 block text-sm text-[var(--color-muted-foreground)]">{item.description}</span>
              </span>
              <Badge variant={enabled ? 'success' : 'neutral'}>{enabled ? 'Enabled' : 'Disabled'}</Badge>
            </label>
          )
        })}
      </div>
    </section>
  )
}
