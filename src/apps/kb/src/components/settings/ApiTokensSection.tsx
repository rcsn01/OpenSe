import { useState } from 'react'
import { Badge, Button, EmptyState, Input, Select } from '@repo/ui'
import { KeyRound, Trash2 } from 'lucide-react'
import { useAuth } from '@repo/shared/auth/context'
import { toast } from 'sonner'
import { useCreateApiToken, useRevokeApiToken } from '../../hooks/queries/useSettings'
import type { FeatureFlags, OpenKbApiToken } from '../../types'
import { generateApiToken, sha256Hex, tokenScopes } from '../../lib/settingsUtils'
import { SecretCopyPanel } from './SecretCopyPanel'

type ApiTokensSectionProps = {
  organisationId: string | null
  featureFlags: FeatureFlags | undefined
  canManageAutomation: boolean
  apiTokens: OpenKbApiToken[]
}

export const ApiTokensSection = ({
  organisationId,
  featureFlags,
  canManageAutomation,
  apiTokens,
}: ApiTokensSectionProps) => {
  const { user } = useAuth()
  const createApiToken = useCreateApiToken()
  const revokeApiToken = useRevokeApiToken()
  const [tokenName, setTokenName] = useState('')
  const [tokenScope, setTokenScope] = useState('issues:read')
  const [tokenExpiryDays, setTokenExpiryDays] = useState('90')
  const [createdToken, setCreatedToken] = useState<string | null>(null)

  const handleCreateToken = async () => {
    if (!organisationId || !user || !tokenName.trim()) return

    try {
      const rawToken = generateApiToken()
      const tokenHash = await sha256Hex(rawToken)
      const expiryDays = Number(tokenExpiryDays)
      const expiresAt = Number.isFinite(expiryDays) && expiryDays > 0
        ? new Date(Date.now() + expiryDays * 86_400_000).toISOString()
        : null

      await createApiToken.mutateAsync({
        organisation_id: organisationId,
        profile_id: user.id,
        name: tokenName,
        token_hash: tokenHash,
        scopes: [tokenScope],
        expires_at: expiresAt,
      })
      setTokenName('')
      setCreatedToken(rawToken)
      toast.success('API token created')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to create API token')
    }
  }

  const handleRevokeToken = async (tokenId: string) => {
    if (!organisationId) return

    try {
      await revokeApiToken.mutateAsync({ organisationId, tokenId })
      toast.success('API token revoked')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to revoke API token')
    }
  }

  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] px-4 py-3">
        <div className="flex items-center gap-2">
          <KeyRound className="h-4 w-4 text-[var(--color-muted-foreground)]" />
          <h2 className="text-sm font-semibold">API tokens</h2>
        </div>
        <Badge variant={featureFlags?.api_tokens_enabled ? 'success' : 'neutral'}>
          {featureFlags?.api_tokens_enabled ? 'Enabled' : 'Feature flag off'}
        </Badge>
      </div>
      <div className="grid gap-4 p-4 xl:grid-cols-[minmax(0,0.75fr)_minmax(0,1.25fr)]">
        <div className="space-y-3">
          <Input
            value={tokenName}
            onChange={(event) => setTokenName(event.target.value)}
            placeholder="Release automation"
            disabled={!featureFlags?.api_tokens_enabled || !canManageAutomation}
          />
          <div className="grid gap-2 sm:grid-cols-2">
            <Select
              aria-label="API token scope"
              className="border border-[var(--color-border)] bg-[var(--color-background)]"
              value={tokenScope}
              onChange={(event) => setTokenScope(event.target.value)}
              disabled={!featureFlags?.api_tokens_enabled || !canManageAutomation}
              options={tokenScopes}
            />
            <Select
              aria-label="API token expiry"
              className="border border-[var(--color-border)] bg-[var(--color-background)]"
              value={tokenExpiryDays}
              onChange={(event) => setTokenExpiryDays(event.target.value)}
              disabled={!featureFlags?.api_tokens_enabled || !canManageAutomation}
              options={[
                { value: '30', label: '30 days' },
                { value: '90', label: '90 days' },
                { value: '365', label: '1 year' },
                { value: '0', label: 'No expiry' },
              ]}
            />
          </div>
          <Button
            type="button"
            onClick={handleCreateToken}
            disabled={!featureFlags?.api_tokens_enabled || !canManageAutomation || !tokenName.trim()}
            loading={createApiToken.isPending}
          >
            <KeyRound className="h-4 w-4" />
            Create token
          </Button>
          {createdToken ? <SecretCopyPanel label="Copy now" secret={createdToken} copiedLabel="Token copied" /> : null}
        </div>
        <div className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-background)]">
          {apiTokens.length === 0 ? (
            <EmptyState title="No API tokens" description="" />
          ) : (
            <div className="divide-y divide-[var(--color-border)]">
              {apiTokens.map((token) => (
                <div key={token.id} className="flex flex-wrap items-center justify-between gap-3 p-3">
                  <div className="min-w-0">
                    <div className="truncate text-sm font-medium">{token.name}</div>
                    <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-[var(--color-muted-foreground)]">
                      <span>{token.scopes.join(', ') || 'No scopes'}</span>
                      <span>Created {token.created_at.slice(0, 10)}</span>
                      {token.expires_at ? <span>Expires {token.expires_at.slice(0, 10)}</span> : <span>No expiry</span>}
                    </div>
                  </div>
                  <div className="flex items-center gap-2">
                    <Badge variant={token.revoked_at ? 'neutral' : 'success'}>{token.revoked_at ? 'Revoked' : 'Active'}</Badge>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      aria-label="Revoke API token"
                      disabled={Boolean(token.revoked_at) || !canManageAutomation || revokeApiToken.isPending}
                      onClick={() => handleRevokeToken(token.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </section>
  )
}
