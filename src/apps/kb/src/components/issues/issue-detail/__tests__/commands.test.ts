import { beforeEach, describe, expect, it, vi } from 'vitest'

const { toastSuccessMock, toastErrorMock } = vi.hoisted(() => ({
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}))

vi.mock('sonner', () => ({
  toast: { success: toastSuccessMock, error: toastErrorMock },
}))

import { runIssueCommand } from '../commands'

describe('runIssueCommand', () => {
  beforeEach(() => {
    toastSuccessMock.mockClear()
    toastErrorMock.mockClear()
  })

  it('toasts the success message and resolves true when the command succeeds', async () => {
    await expect(runIssueCommand(Promise.resolve('ok'), { success: 'Cycle added', error: 'Failed to add cycle' })).resolves.toBe(true)
    expect(toastSuccessMock).toHaveBeenCalledWith('Cycle added')
    expect(toastErrorMock).not.toHaveBeenCalled()
  })

  it('skips the success toast when no success message is given (reaction toggles pin)', async () => {
    await expect(runIssueCommand(Promise.resolve('ok'), { error: 'Failed to update reaction' })).resolves.toBe(true)
    expect(toastSuccessMock).not.toHaveBeenCalled()
    expect(toastErrorMock).not.toHaveBeenCalled()
  })

  it('propagates an Error message as the toast text', async () => {
    await expect(runIssueCommand(Promise.reject(new Error('Supabase says no')), { error: 'Failed to add cycle' })).resolves.toBe(false)
    expect(toastErrorMock).toHaveBeenCalledWith('Supabase says no')
    expect(toastSuccessMock).not.toHaveBeenCalled()
  })

  it('falls back to the error string for non-Error rejections', async () => {
    await expect(runIssueCommand(Promise.reject('network gone'), { error: 'Failed to update vote' })).resolves.toBe(false)
    expect(toastErrorMock).toHaveBeenCalledWith('Failed to update vote')
    expect(toastSuccessMock).not.toHaveBeenCalled()
  })

  it('resolves false on failure so callers keep their selection state', async () => {
    await expect(runIssueCommand(Promise.reject(new Error('nope')), { success: 'Vote added', error: 'Failed to update vote' })).resolves.toBe(false)
    expect(toastSuccessMock).not.toHaveBeenCalled()
  })
})