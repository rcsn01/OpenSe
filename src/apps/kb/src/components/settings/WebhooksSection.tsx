import { useState } from 'react'
import { Badge, Button, EmptyState, Input } from '@repo/ui'
import { Activity, Trash2, Webhook } from 'lucide-react'
import { toast } from 'sonner'
import { useCreateWebhook, useDeleteWebhook, useUpdateWebhook } from '../../hooks/queries/useSettings'
import type { OpenKbWebhook, OpenKbWebhookLog, OpenKbWebhookStatus } from '../../types'
import { generateWebhookSecret, sha256Hex, webhookEvents } from '../../lib/settingsUtils'
import { SecretCopyPanel } from './SecretCopyPanel'

type WebhooksSectionProps = {
  organisationId: string | null
  canManageAutomation: boolean
  webhooks: OpenKbWebhook[]
  webhookLogs: OpenKbWebhookLog[]
}

export const WebhooksSection = ({
  organisationId,
  canManageAutomation,
  webhooks,
  webhookLogs,
}: WebhooksSectionProps) => {
  const createWebhook = useCreateWebhook()
  const updateWebhook = useUpdateWebhook()
  const deleteWebhook = useDeleteWebhook()
  const [webhookName, setWebhookName] = useState('')
  const [webhookUrl, setWebhookUrl] = useState('')
  const [webhookEventsValue, setWebhookEventsValue] = useState<string[]>(['issue.created', 'issue.updated'])
  const [createdWebhookSecret, setCreatedWebhookSecret] = useState<string | null>(null)

  const handleWebhookEventToggle = (eventName: string, enabled: boolean) => {
    setWebhookEventsValue((current) => {
      const next = enabled
        ? [...new Set([...current, eventName])]
        : current.filter((item) => item !== eventName)
      return next.length > 0 ? next : current
    })
  }

  const handleCreateWebhook = async () => {
    if (!organisationId || !webhookName.trim() || !webhookUrl.trim()) return

    try {
      const rawSecret = generateWebhookSecret()
      await createWebhook.mutateAsync({
        organisation_id: organisationId,
        name: webhookName,
        url: webhookUrl,
        events: webhookEventsValue,
        status: 'active',
        secret_hash: await sha256Hex(rawSecret),
      })
      setWebhookName('')
      setWebhookUrl('')
      setCreatedWebhookSecret(rawSecret)
      toast.success('Webhook created')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to create webhook')
    }
  }

  const handleWebhookStatus = async (webhookId: string, status: OpenKbWebhookStatus) => {
    if (!organisationId) return

    try {
      await updateWebhook.mutateAsync({
        id: webhookId,
        organisation_id: organisationId,
        status,
      })
      toast.success('Webhook updated')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update webhook')
    }
  }

  const handleDeleteWebhook = async (webhookId: string) => {
    if (!organisationId) return

    try {
      await deleteWebhook.mutateAsync({ organisationId, webhookId })
      toast.success('Webhook removed')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to remove webhook')
    }
  }

  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] px-4 py-3">
        <div className="flex items-center gap-2">
          <Webhook className="h-4 w-4 text-[var(--color-muted-foreground)]" />
          <h2 className="text-sm font-semibold">Webhooks</h2>
        </div>
        <Badge variant={canManageAutomation ? 'success' : 'neutral'}>Automation</Badge>
      </div>
      <div className="grid gap-4 p-4 xl:grid-cols-[minmax(0,0.78fr)_minmax(0,1.22fr)]">
        <div className="space-y-3">
          <Input
            value={webhookName}
            onChange={(event) => setWebhookName(event.target.value)}
            placeholder="Issue event relay"
            disabled={!canManageAutomation}
          />
          <Input
            value={webhookUrl}
            onChange={(event) => setWebhookUrl(event.target.value)}
            placeholder="https://example.com/open-kb/webhook"
            disabled={!canManageAutomation}
          />
          <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-background)] p-3">
            <div className="mb-2 text-xs font-medium uppercase text-[var(--color-muted-foreground)]">Events</div>
            <div className="grid gap-2 sm:grid-cols-2">
              {webhookEvents.map((eventItem) => (
                <label key={eventItem.value} className="inline-flex items-center gap-2 text-sm">
                  <input
                    type="checkbox"
                    className="h-4 w-4 accent-[var(--color-primary)]"
                    checked={webhookEventsValue.includes(eventItem.value)}
                    disabled={!canManageAutomation}
                    onChange={(event) => handleWebhookEventToggle(eventItem.value, event.target.checked)}
                  />
                  {eventItem.label}
                </label>
              ))}
            </div>
          </div>
          <Button
            type="button"
            onClick={handleCreateWebhook}
            disabled={!canManageAutomation || !webhookName.trim() || !webhookUrl.trim()}
            loading={createWebhook.isPending}
          >
            <Webhook className="h-4 w-4" />
            Create webhook
          </Button>
          {createdWebhookSecret ? (
            <SecretCopyPanel label="Signing secret" secret={createdWebhookSecret} copiedLabel="Webhook secret copied" />
          ) : null}
        </div>

        <div className="space-y-4">
          <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-background)]">
            {webhooks.length === 0 ? (
              <EmptyState title="No webhooks" description="" />
            ) : (
              <div className="divide-y divide-[var(--color-border)]">
                {webhooks.map((webhook) => (
                  <div key={webhook.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                    <div className="min-w-0">
                      <div className="truncate text-sm font-medium">{webhook.name}</div>
                      <div className="mt-1 truncate text-xs text-[var(--color-muted-foreground)]">{webhook.url}</div>
                      <div className="mt-1 text-xs text-[var(--color-muted-foreground)]">{webhook.events.join(', ')}</div>
                    </div>
                    <div className="flex items-center gap-2">
                      <Badge variant={webhook.status === 'active' ? 'success' : 'neutral'}>{webhook.status}</Badge>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={!canManageAutomation || updateWebhook.isPending}
                        onClick={() => handleWebhookStatus(webhook.id, webhook.status === 'active' ? 'paused' : 'active')}
                      >
                        {webhook.status === 'active' ? 'Pause' : 'Activate'}
                      </Button>
                      <Button
                        type="button"
                        size="icon"
                        variant="ghost"
                        aria-label="Remove webhook"
                        disabled={!canManageAutomation || deleteWebhook.isPending}
                        onClick={() => handleDeleteWebhook(webhook.id)}
                      >
                        <Trash2 className="h-4 w-4" />
                      </Button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-background)]">
            <div className="flex items-center justify-between border-b border-[var(--color-border)] px-3 py-2">
              <div className="inline-flex items-center gap-2 text-sm font-semibold">
                <Activity className="h-4 w-4 text-[var(--color-muted-foreground)]" />
                Delivery logs
              </div>
              <Badge variant="outline">{webhookLogs.length}</Badge>
            </div>
            {webhookLogs.length === 0 ? (
              <EmptyState title="No delivery logs" description="" />
            ) : (
              <div className="max-h-96 divide-y divide-[var(--color-border)] overflow-y-auto">
                {webhookLogs.map((log) => (
                  <div key={log.id} className="grid gap-2 p-3 text-sm md:grid-cols-[minmax(0,1fr)_8rem_8rem] md:items-center">
                    <div className="min-w-0">
                      <div className="truncate font-medium">{log.webhook?.name ?? log.name ?? 'Webhook delivery'}</div>
                      <div className="mt-1 truncate text-xs text-[var(--color-muted-foreground)]">{log.webhook?.url ?? log.external_id ?? 'No endpoint recorded'}</div>
                    </div>
                    <Badge variant={log.status === 'success' ? 'success' : log.status === 'failed' ? 'danger' : 'neutral'}>
                      {log.http_status ?? log.status ?? 'pending'}
                    </Badge>
                    <div className="text-xs text-[var(--color-muted-foreground)]">
                      <div>{log.created_at.slice(0, 10)}</div>
                      <div>{log.attempt_count} attempt{log.attempt_count === 1 ? '' : 's'}</div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </section>
  )
}
