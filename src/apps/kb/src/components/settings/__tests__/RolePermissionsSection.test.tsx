import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ComponentProps } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { useSetRolePermissionMock, mutateAsyncMock, toastSuccessMock, toastErrorMock } = vi.hoisted(() => ({
  useSetRolePermissionMock: vi.fn(),
  mutateAsyncMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}))

vi.mock('../../../hooks/queries/useSettings', () => ({ useSetRolePermission: useSetRolePermissionMock }))
vi.mock('sonner', () => ({ toast: { success: toastSuccessMock, error: toastErrorMock } }))

import { RolePermissionsSection } from '../RolePermissionsSection'
import type { AppPermission, OpenKbRole } from '../../../types'

const organisationId = 'org-1'
const makeRole = (name: string, id = name.toLowerCase().replaceAll(' ', '-')): OpenKbRole => ({
  id,
  organisation_id: organisationId,
  name,
  description: null,
  role_rank: 1,
  created_at: '2026-01-01T00:00:00.000Z',
  updated_at: null,
  permission_codes: [],
})
const makePermission = (code: string, pageKey: string | null): AppPermission => ({
  code,
  description: `${code} description`,
  page_key: pageKey,
  action_key: null,
  label: code,
  sort_order: 0,
  hidden: false,
  deprecated: false,
})
const renderRoles = (overrides: Partial<ComponentProps<typeof RolePermissionsSection>> = {}) => render(
  <RolePermissionsSection
    organisationId={organisationId}
    roles={[makeRole('Member')]}
    appPermissions={[makePermission('settings.view', 'settings')]}
    canManageRoles
    {...overrides}
  />,
)

beforeEach(() => {
  vi.clearAllMocks()
  mutateAsyncMock.mockResolvedValue(undefined)
  useSetRolePermissionMock.mockReturnValue({ mutateAsync: mutateAsyncMock, isPending: false })
})

describe('RolePermissionsSection', () => {
  it('preserves first-seen grouping order, formats labels, and distinguishes null from empty page keys', () => {
    const projectPermission = makePermission('projects.read', 'projects')
    const emptyPagePermission = makePermission('unmapped.explicit-empty', '')
    const nullPagePermission = makePermission('unmapped.null', null)
    renderRoles({ appPermissions: [projectPermission, emptyPagePermission, nullPagePermission] })

    expect(screen.getByText('Projects')).toBeInTheDocument()
    expect(screen.getByText('Other')).toBeInTheDocument()
    expect(screen.getByText('projects.read description')).toBeInTheDocument()
    expect(screen.getByText('unmapped.explicit-empty description')).toBeInTheDocument()
    expect(screen.getByText('unmapped.null description')).toBeInTheDocument()
    expect(screen.getByText('projects.read').compareDocumentPosition(screen.getByText('unmapped.explicit-empty')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByText('unmapped.explicit-empty').compareDocumentPosition(screen.getByText('Other')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
    expect(screen.getByText('Other').compareDocumentPosition(screen.getByText('unmapped.null')) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()
  })

  it('protects Owner case-insensitively without trimming and submits permission changes', async () => {
    const user = userEvent.setup()
    const roles = [makeRole('Owner', 'owner-case'), makeRole('OWNER', 'upper-owner'), makeRole(' Owner ', 'spaced-owner')]
    renderRoles({ roles })

    const toggles = screen.getAllByRole('button', { name: 'Off' })
    expect(toggles[0]).toBeDisabled()
    expect(toggles[1]).toBeDisabled()
    expect(toggles[2]).toBeEnabled()
    await user.click(toggles[2])

    expect(mutateAsyncMock).toHaveBeenCalledWith({
      organisation_id: organisationId,
      role_id: 'spaced-owner',
      permission_code: 'settings.view',
      enabled: true,
    })
    expect(toastSuccessMock).toHaveBeenCalledWith('Role permission updated')
  })

  it('disables permission changes without role access or while the mutation is pending', () => {
    const { rerender } = renderRoles({ canManageRoles: false })
    expect(screen.getByRole('button', { name: 'Off' })).toBeDisabled()

    useSetRolePermissionMock.mockReturnValue({ mutateAsync: mutateAsyncMock, isPending: true })
    rerender(
      <RolePermissionsSection
        organisationId={organisationId}
        roles={[makeRole('Member')]}
        appPermissions={[makePermission('settings.view', 'settings')]}
        canManageRoles
      />,
    )
    expect(screen.getByRole('button', { name: 'Off' })).toBeDisabled()
  })

  it('reports mutation errors with the existing fallback', async () => {
    const user = userEvent.setup()
    mutateAsyncMock.mockRejectedValueOnce(new Error('write failed')).mockRejectedValueOnce('offline')
    const { rerender } = renderRoles()

    await user.click(screen.getByRole('button', { name: 'Off' }))
    expect(toastErrorMock).toHaveBeenCalledWith('write failed')
    rerender(
      <RolePermissionsSection
        organisationId={organisationId}
        roles={[makeRole('Member')]}
        appPermissions={[makePermission('settings.view', 'settings')]}
        canManageRoles
      />,
    )
    await user.click(screen.getByRole('button', { name: 'Off' }))
    expect(toastErrorMock).toHaveBeenLastCalledWith('Failed to update role permission')
  })

  it('does not update without an organisation and shows the empty roles state', async () => {
    const user = userEvent.setup()
    const { rerender } = renderRoles({ organisationId: null })
    await user.click(screen.getByRole('button', { name: 'Off' }))
    expect(mutateAsyncMock).not.toHaveBeenCalled()

    rerender(
      <RolePermissionsSection
        organisationId={null}
        roles={[]}
        appPermissions={[makePermission('settings.view', 'settings')]}
        canManageRoles
      />,
    )
    expect(screen.getByText('No Open-KB roles')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Off' })).not.toBeInTheDocument()
  })
})
