import { webcrypto } from 'node:crypto'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  useAuthMock,
  useCreateApiTokenMock,
  useRevokeApiTokenMock,
  createApiTokenMock,
  revokeApiTokenMock,
  toastSuccessMock,
  toastErrorMock,
} = vi.hoisted(() => ({
  useAuthMock: vi.fn(),
  useCreateApiTokenMock: vi.fn(),
  useRevokeApiTokenMock: vi.fn(),
  createApiTokenMock: vi.fn(),
  revokeApiTokenMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}))

vi.mock('@repo/shared/auth/context', () => ({ useAuth: useAuthMock }))
vi.mock('../../../hooks/queries/useSettings', () => ({
  useCreateApiToken: useCreateApiTokenMock,
  useRevokeApiToken: useRevokeApiTokenMock,
}))
vi.mock('sonner', () => ({ toast: { success: toastSuccessMock, error: toastErrorMock } }))

import { ApiTokensSection } from '../ApiTokensSection'
import type { FeatureFlags, OpenKbApiToken } from '../../../types'

const organisationId = 'org-1'
const featureFlags: FeatureFlags = {
  organisation_id: organisationId,
  github_sync_enabled: false,
  slack_sync_enabled: false,
  api_tokens_enabled: true,
  updated_at: '2026-01-01T00:00:00.000Z',
  updated_by: null,
}
const makeToken = (overrides: Partial<OpenKbApiToken> = {}): OpenKbApiToken => ({
  id: 'token-1',
  organisation_id: organisationId,
  profile_id: 'profile-1',
  name: 'Release automation',
  scopes: ['issues:read'],
  expires_at: null,
  last_used_at: null,
  revoked_at: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: null,
  ...overrides,
})

const renderTokens = (overrides: Partial<ComponentProps<typeof ApiTokensSection>> = {}) => render(
  <ApiTokensSection
    organisationId={organisationId}
    featureFlags={featureFlags}
    canManageAutomation
    apiTokens={[]}
    {...overrides}
  />,
)

afterEach(() => vi.unstubAllGlobals())

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('crypto', webcrypto)
  useAuthMock.mockReturnValue({ user: { id: 'profile-1' } })
  createApiTokenMock.mockResolvedValue(makeToken())
  revokeApiTokenMock.mockResolvedValue(undefined)
  useCreateApiTokenMock.mockReturnValue({ mutateAsync: createApiTokenMock, isPending: false })
  useRevokeApiTokenMock.mockReturnValue({ mutateAsync: revokeApiTokenMock, isPending: false })
})

describe('ApiTokensSection', () => {
  it('shows the supported scope and expiry choices with their defaults', () => {
    renderTokens()

    expect(screen.getByRole('combobox', { name: 'API token scope' })).toHaveValue('issues:read')
    expect(screen.getByRole('option', { name: 'Issues read' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Issues write' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Projects read' })).toBeInTheDocument()
    expect(screen.getByRole('option', { name: 'Automation write' })).toBeInTheDocument()
    expect(screen.getByRole('combobox', { name: 'API token expiry' })).toHaveValue('90')
    expect(screen.getByRole('option', { name: 'No expiry' })).toBeInTheDocument()
  })

  it('creates a hashed token with the selected expiry and keeps scope/expiry after success', async () => {
    const user = userEvent.setup()
    renderTokens()

    await user.type(screen.getByPlaceholderText('Release automation'), '  build agent  ')
    await user.selectOptions(screen.getByRole('combobox', { name: 'API token expiry' }), '90')
    await user.click(screen.getByRole('button', { name: 'Create token' }))

    await waitFor(() => expect(createApiTokenMock).toHaveBeenCalledOnce())
    const input = createApiTokenMock.mock.calls[0][0]
    expect(input).toMatchObject({
      organisation_id: organisationId,
      profile_id: 'profile-1',
      name: '  build agent  ',
      scopes: ['issues:read'],
    })
    expect(input.token_hash).toMatch(/^[a-f0-9]{64}$/)
    const expiresAt = new Date(input.expires_at).getTime()
    expect(Number.isFinite(expiresAt)).toBe(true)
    expect(expiresAt).toBeGreaterThan(Date.now())
    expect(expiresAt - Date.now()).toBeGreaterThan(89 * 86_400_000)
    expect(expiresAt - Date.now()).toBeLessThanOrEqual(90 * 86_400_000)
    expect(await screen.findByText(/^okb_/)).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Release automation')).toHaveValue('')
    expect(screen.getByRole('combobox', { name: 'API token scope' })).toHaveValue('issues:read')
    expect(screen.getByRole('combobox', { name: 'API token expiry' })).toHaveValue('90')
    expect(toastSuccessMock).toHaveBeenCalledWith('API token created')
  })

  it('uses no expiry when selected and retains fields without publishing a failed token', async () => {
    const user = userEvent.setup()
    createApiTokenMock.mockRejectedValueOnce(new Error('write failed'))
    renderTokens()

    await user.type(screen.getByPlaceholderText('Release automation'), 'No-expiry token')
    await user.selectOptions(screen.getByRole('combobox', { name: 'API token expiry' }), '0')
    await user.click(screen.getByRole('button', { name: 'Create token' }))

    await waitFor(() => expect(toastErrorMock).toHaveBeenCalledWith('write failed'))
    expect(createApiTokenMock).toHaveBeenCalledWith(expect.objectContaining({ expires_at: null }))
    expect(screen.getByPlaceholderText('Release automation')).toHaveValue('No-expiry token')
    expect(screen.getByRole('combobox', { name: 'API token expiry' })).toHaveValue('0')
    expect(screen.queryByText(/^okb_/)).not.toBeInTheDocument()
  })

  it('retains a previously created token when a later create fails', async () => {
    const user = userEvent.setup()
    createApiTokenMock.mockResolvedValueOnce(makeToken()).mockRejectedValueOnce('offline')
    renderTokens()

    const name = screen.getByPlaceholderText('Release automation')
    await user.type(name, 'First token')
    await user.click(screen.getByRole('button', { name: 'Create token' }))
    const previousToken = await screen.findByText(/^okb_/)
    const previousValue = previousToken.textContent

    await user.type(name, 'Second token')
    await user.click(screen.getByRole('button', { name: 'Create token' }))

    await waitFor(() => expect(toastErrorMock).toHaveBeenCalledWith('Failed to create API token'))
    expect(screen.getByText(previousValue!)).toBeInTheDocument()
    expect(name).toHaveValue('Second token')
  })

  it('allows revocation while the token feature flag is off', async () => {
    const user = userEvent.setup()
    renderTokens({
      featureFlags: { ...featureFlags, api_tokens_enabled: false },
      apiTokens: [makeToken()],
    })

    expect(screen.getByPlaceholderText('Release automation')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Create token' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Revoke API token' })).toBeEnabled()
    await user.click(screen.getByRole('button', { name: 'Revoke API token' }))

    expect(revokeApiTokenMock).toHaveBeenCalledWith({ organisationId, tokenId: 'token-1' })
    expect(toastSuccessMock).toHaveBeenCalledWith('API token revoked')
  })

  it('requires an authenticated user and respects access, pending, and revoked state', async () => {
    const user = userEvent.setup()
    useAuthMock.mockReturnValue({ user: null })
    const { rerender } = renderTokens()
    await user.type(screen.getByPlaceholderText('Release automation'), 'Build agent')
    await user.click(screen.getByRole('button', { name: 'Create token' }))
    expect(createApiTokenMock).not.toHaveBeenCalled()

    rerender(
      <ApiTokensSection
        organisationId={organisationId}
        featureFlags={featureFlags}
        canManageAutomation={false}
        apiTokens={[makeToken(), makeToken({ id: 'revoked', revoked_at: '2026-01-02T00:00:00.000Z' })]}
      />,
    )
    expect(screen.getByPlaceholderText('Release automation')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Create token' })).toBeDisabled()
    expect(screen.getAllByRole('button', { name: 'Revoke API token' }).every((button) => (button as HTMLButtonElement).disabled)).toBe(true)

    useCreateApiTokenMock.mockReturnValue({ mutateAsync: createApiTokenMock, isPending: true })
    useRevokeApiTokenMock.mockReturnValue({ mutateAsync: revokeApiTokenMock, isPending: true })
    rerender(
      <ApiTokensSection
        organisationId={organisationId}
        featureFlags={featureFlags}
        canManageAutomation
        apiTokens={[makeToken()]}
      />,
    )
    expect(screen.getByRole('button', { name: 'Create token' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Revoke API token' })).toBeDisabled()
  })

  it('guards missing organisation and shows the empty token state', async () => {
    const user = userEvent.setup()
    const { rerender } = renderTokens({ organisationId: null })
    expect(screen.getByText('No API tokens')).toBeInTheDocument()
    await user.type(screen.getByPlaceholderText('Release automation'), 'Build agent')
    await user.click(screen.getByRole('button', { name: 'Create token' }))
    expect(createApiTokenMock).not.toHaveBeenCalled()

    rerender(
      <ApiTokensSection
        organisationId={null}
        featureFlags={featureFlags}
        canManageAutomation
        apiTokens={[]}
      />,
    )
    expect(screen.queryByRole('button', { name: 'Revoke API token' })).not.toBeInTheDocument()
  })
})
