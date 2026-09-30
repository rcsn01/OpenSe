import { webcrypto } from 'node:crypto'
import { render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

const {
  useCreateWebhookMock,
  useUpdateWebhookMock,
  useDeleteWebhookMock,
  createWebhookMock,
  updateWebhookMock,
  deleteWebhookMock,
  toastSuccessMock,
  toastErrorMock,
} = vi.hoisted(() => ({
  useCreateWebhookMock: vi.fn(),
  useUpdateWebhookMock: vi.fn(),
  useDeleteWebhookMock: vi.fn(),
  createWebhookMock: vi.fn(),
  updateWebhookMock: vi.fn(),
  deleteWebhookMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}))

vi.mock('../../../hooks/queries/useSettings', () => ({
  useCreateWebhook: useCreateWebhookMock,
  useUpdateWebhook: useUpdateWebhookMock,
  useDeleteWebhook: useDeleteWebhookMock,
}))
vi.mock('sonner', () => ({ toast: { success: toastSuccessMock, error: toastErrorMock } }))

import { WebhooksSection } from '../WebhooksSection'
import type { OpenKbWebhook } from '../../../types'

const organisationId = 'org-1'
const makeWebhook = (overrides: Partial<OpenKbWebhook> = {}): OpenKbWebhook => ({
  id: 'webhook-1',
  organisation_id: organisationId,
  name: 'Issue relay',
  url: 'https://example.com/hook',
  events: ['issue.created'],
  status: 'active',
  description_text: null,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: null,
  deleted_at: null,
  ...overrides,
})

const renderWebhooks = (overrides: Partial<ComponentProps<typeof WebhooksSection>> = {}) => render(
  <WebhooksSection
    organisationId={organisationId}
    canManageAutomation
    webhooks={[]}
    webhookLogs={[]}
    {...overrides}
  />,
)

afterEach(() => vi.unstubAllGlobals())

beforeEach(() => {
  vi.clearAllMocks()
  vi.stubGlobal('crypto', webcrypto)
  createWebhookMock.mockResolvedValue(makeWebhook())
  updateWebhookMock.mockResolvedValue(makeWebhook())
  deleteWebhookMock.mockResolvedValue(undefined)
  useCreateWebhookMock.mockReturnValue({ mutateAsync: createWebhookMock, isPending: false })
  useUpdateWebhookMock.mockReturnValue({ mutateAsync: updateWebhookMock, isPending: false })
  useDeleteWebhookMock.mockReturnValue({ mutateAsync: deleteWebhookMock, isPending: false })
})

describe('WebhooksSection', () => {
  it('shows all events, defaults the first two, and never clears the last selected event', async () => {
    const user = userEvent.setup()
    renderWebhooks()

    const issueCreated = screen.getByRole('checkbox', { name: /Issue created/ })
    const issueUpdated = screen.getByRole('checkbox', { name: /Issue updated/ })
    const commentCreated = screen.getByRole('checkbox', { name: /Comment created/ })
    expect(issueCreated).toBeChecked()
    expect(issueUpdated).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Project updated/ })).not.toBeChecked()

    await user.click(issueCreated)
    await user.click(issueUpdated)
    expect(issueUpdated).toBeChecked()
    await user.click(commentCreated)
    expect(commentCreated).toBeChecked()
  })

  it('passes original nonempty input, hashes the generated secret, and resets only on success', async () => {
    const user = userEvent.setup()
    renderWebhooks()

    await user.type(screen.getByPlaceholderText('Issue event relay'), '  release relay  ')
    await user.type(screen.getByPlaceholderText('https://example.com/open-kb/webhook'), 'not a URL')
    await user.click(screen.getByRole('checkbox', { name: /Issue created/ }))
    await user.click(screen.getByRole('checkbox', { name: /Comment created/ }))
    await user.click(screen.getByRole('button', { name: 'Create webhook' }))

    await waitFor(() => expect(createWebhookMock).toHaveBeenCalledOnce())
    const input = createWebhookMock.mock.calls[0][0]
    expect(input).toMatchObject({
      organisation_id: organisationId,
      name: '  release relay  ',
      url: 'not a URL',
      events: ['issue.updated', 'comment.created'],
      status: 'active',
    })
    expect(input.secret_hash).toMatch(/^[a-f0-9]{64}$/)
    expect(screen.getByPlaceholderText('Issue event relay')).toHaveValue('')
    expect(screen.getByPlaceholderText('https://example.com/open-kb/webhook')).toHaveValue('')
    expect(screen.getByRole('checkbox', { name: /Issue updated/ })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: /Comment created/ })).toBeChecked()
    expect(screen.getByText(/^whsec_/)).toBeInTheDocument()
    expect(toastSuccessMock).toHaveBeenCalledWith('Webhook created')
  })

  it('retains form values and does not reveal a secret after a fresh failed create', async () => {
    const user = userEvent.setup()
    createWebhookMock.mockRejectedValueOnce('offline')
    renderWebhooks()

    await user.type(screen.getByPlaceholderText('Issue event relay'), 'Build relay')
    await user.type(screen.getByPlaceholderText('https://example.com/open-kb/webhook'), 'not a URL')
    await user.click(screen.getByRole('button', { name: 'Create webhook' }))

    await waitFor(() => expect(toastErrorMock).toHaveBeenCalledWith('Failed to create webhook'))
    expect(screen.getByPlaceholderText('Issue event relay')).toHaveValue('Build relay')
    expect(screen.getByPlaceholderText('https://example.com/open-kb/webhook')).toHaveValue('not a URL')
    expect(screen.queryByText(/^whsec_/)).not.toBeInTheDocument()
  })

  it('keeps a previously displayed secret when a later create fails', async () => {
    const user = userEvent.setup()
    createWebhookMock.mockResolvedValueOnce(makeWebhook()).mockRejectedValueOnce(new Error('offline'))
    renderWebhooks()

    const name = screen.getByPlaceholderText('Issue event relay')
    const url = screen.getByPlaceholderText('https://example.com/open-kb/webhook')
    await user.type(name, 'First relay')
    await user.type(url, 'https://example.com/first')
    await user.click(screen.getByRole('button', { name: 'Create webhook' }))
    const secret = await screen.findByText(/^whsec_/)
    const priorSecret = secret.textContent

    await user.type(name, 'Second relay')
    await user.type(url, 'https://example.com/second')
    await user.click(screen.getByRole('button', { name: 'Create webhook' }))

    await waitFor(() => expect(toastErrorMock).toHaveBeenCalledWith('offline'))
    expect(screen.getByText(priorSecret!)).toBeInTheDocument()
    expect(name).toHaveValue('Second relay')
    expect(url).toHaveValue('https://example.com/second')
  })

  it('toggles active and non-active statuses and removes rows', async () => {
    const user = userEvent.setup()
    renderWebhooks({ webhooks: [makeWebhook(), makeWebhook({ id: 'webhook-2', status: 'disabled' })] })

    await user.click(screen.getByRole('button', { name: 'Pause' }))
    await user.click(screen.getByRole('button', { name: 'Activate' }))
    await user.click(screen.getAllByRole('button', { name: 'Remove webhook' })[0])

    expect(updateWebhookMock).toHaveBeenNthCalledWith(1, { id: 'webhook-1', organisation_id: organisationId, status: 'paused' })
    expect(updateWebhookMock).toHaveBeenNthCalledWith(2, { id: 'webhook-2', organisation_id: organisationId, status: 'active' })
    expect(deleteWebhookMock).toHaveBeenCalledWith({ organisationId, webhookId: 'webhook-1' })
    expect(toastSuccessMock).toHaveBeenCalledWith('Webhook updated')
    expect(toastSuccessMock).toHaveBeenCalledWith('Webhook removed')
  })

  it('disables automation controls without access and while their mutations are pending', async () => {
    const user = userEvent.setup()
    const { rerender } = renderWebhooks({ canManageAutomation: false, webhooks: [makeWebhook()] })

    expect(screen.getByPlaceholderText('Issue event relay')).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Pause' })).toBeDisabled()

    useCreateWebhookMock.mockReturnValue({ mutateAsync: createWebhookMock, isPending: true })
    useUpdateWebhookMock.mockReturnValue({ mutateAsync: updateWebhookMock, isPending: true })
    useDeleteWebhookMock.mockReturnValue({ mutateAsync: deleteWebhookMock, isPending: true })
    rerender(
      <WebhooksSection
        organisationId={organisationId}
        canManageAutomation
        webhooks={[makeWebhook()]}
        webhookLogs={[]}
      />,
    )
    await user.type(screen.getByPlaceholderText('Issue event relay'), 'Relay')
    await user.type(screen.getByPlaceholderText('https://example.com/open-kb/webhook'), 'https://example.com/hook')

    expect(screen.getByRole('button', { name: 'Create webhook' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Pause' })).toBeDisabled()
    expect(screen.getByRole('button', { name: 'Remove webhook' })).toBeDisabled()
  })

  it('shows empty states and copies a generated secret with immediate feedback', async () => {
    const user = userEvent.setup()
    const writeText = vi.fn().mockResolvedValue(undefined)
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } })
    renderWebhooks()

    expect(screen.getByText('No webhooks')).toBeInTheDocument()
    expect(screen.getByText('No delivery logs')).toBeInTheDocument()
    await user.type(screen.getByPlaceholderText('Issue event relay'), 'Build relay')
    await user.type(screen.getByPlaceholderText('https://example.com/open-kb/webhook'), 'https://example.com/hook')
    await user.click(screen.getByRole('button', { name: 'Create webhook' }))
    const secret = await screen.findByText(/^whsec_/)
    await user.click(screen.getByRole('button', { name: 'Copy signing secret' }))

    expect(writeText).toHaveBeenCalledWith(secret.textContent)
    expect(toastSuccessMock).toHaveBeenCalledWith('Webhook secret copied')
  })
})
