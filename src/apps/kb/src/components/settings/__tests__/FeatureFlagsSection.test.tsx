import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { useUpdateFeatureFlagsMock, mutateAsyncMock, toastSuccessMock, toastErrorMock } = vi.hoisted(() => ({
  useUpdateFeatureFlagsMock: vi.fn(),
  mutateAsyncMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}))

vi.mock('../../../hooks/queries/useSettings', () => ({
  useUpdateFeatureFlags: useUpdateFeatureFlagsMock,
}))
vi.mock('sonner', () => ({ toast: { success: toastSuccessMock, error: toastErrorMock } }))

import { FeatureFlagsSection } from '../FeatureFlagsSection'
import type { FeatureFlags } from '../../../types'

const organisationId = 'org-1'
const featureFlags: FeatureFlags = {
  organisation_id: organisationId,
  github_sync_enabled: false,
  slack_sync_enabled: false,
  api_tokens_enabled: true,
  updated_at: '2026-01-01T00:00:00.000Z',
  updated_by: null,
}

beforeEach(() => {
  vi.clearAllMocks()
  mutateAsyncMock.mockResolvedValue(featureFlags)
  useUpdateFeatureFlagsMock.mockReturnValue({ mutateAsync: mutateAsyncMock, isPending: false })
})

describe('FeatureFlagsSection', () => {
  it('shows the current flags and disables changes without integration access', () => {
    render(<FeatureFlagsSection organisationId={organisationId} featureFlags={featureFlags} canManageIntegrations={false} />)

    expect(screen.getByRole('heading', { name: 'Feature flags' })).toBeInTheDocument()
    expect(screen.getByRole('checkbox', { name: /GitHub sync/ })).not.toBeChecked()
    expect(screen.getByRole('checkbox', { name: /API tokens/ })).toBeChecked()
    expect(screen.getAllByText('Disabled')).toHaveLength(2)
    expect(screen.getAllByText('Enabled')).toHaveLength(1)
    expect(screen.getByRole('checkbox', { name: /GitHub sync/ })).toBeDisabled()
  })

  it('updates the selected flag and reports success', async () => {
    const user = userEvent.setup()
    render(<FeatureFlagsSection organisationId={organisationId} featureFlags={featureFlags} canManageIntegrations />)

    await user.click(screen.getByRole('checkbox', { name: /GitHub sync/ }))

    expect(mutateAsyncMock).toHaveBeenCalledWith({ organisation_id: organisationId, github_sync_enabled: true })
    expect(toastSuccessMock).toHaveBeenCalledWith('Feature flag updated')
  })

  it('does not submit without organisation or loaded flags and disables while pending', async () => {
    const user = userEvent.setup()
    useUpdateFeatureFlagsMock.mockReturnValue({ mutateAsync: mutateAsyncMock, isPending: true })
    const { rerender } = render(<FeatureFlagsSection organisationId={organisationId} featureFlags={featureFlags} canManageIntegrations />)

    expect(screen.getByRole('checkbox', { name: /GitHub sync/ })).toBeDisabled()
    rerender(<FeatureFlagsSection organisationId={null} featureFlags={featureFlags} canManageIntegrations />)
    expect(screen.getByRole('checkbox', { name: /GitHub sync/ })).toBeDisabled()
    rerender(<FeatureFlagsSection organisationId={organisationId} featureFlags={undefined} canManageIntegrations />)
    await user.click(screen.getByRole('checkbox', { name: /GitHub sync/ }))

    expect(mutateAsyncMock).not.toHaveBeenCalled()
  })

  it('reports mutation errors and preserves the non-Error fallback', async () => {
    const user = userEvent.setup()
    mutateAsyncMock.mockRejectedValueOnce(new Error('write failed')).mockRejectedValueOnce('offline')
    render(<FeatureFlagsSection organisationId={organisationId} featureFlags={featureFlags} canManageIntegrations />)

    await user.click(screen.getByRole('checkbox', { name: /GitHub sync/ }))
    expect(toastErrorMock).toHaveBeenCalledWith('write failed')

    await user.click(screen.getByRole('checkbox', { name: /Slack sync/ }))
    expect(toastErrorMock).toHaveBeenCalledWith('Failed to update feature flag')
  })
})
