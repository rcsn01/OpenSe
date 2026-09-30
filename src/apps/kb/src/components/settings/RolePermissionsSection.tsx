import { useMemo } from 'react'
import { Badge, EmptyState, cn } from '@repo/ui'
import { KeyRound, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { useSetRolePermission } from '../../hooks/queries/useSettings'
import type { AppPermission, OpenKbRole } from '../../types'
import { formatGroupLabel, groupPermissions, roleCanToggle } from '../../lib/settingsUtils'

type RolePermissionsSectionProps = {
  organisationId: string | null
  roles: OpenKbRole[]
  appPermissions: AppPermission[]
  canManageRoles: boolean
}

export const RolePermissionsSection = ({
  organisationId,
  roles,
  appPermissions,
  canManageRoles,
}: RolePermissionsSectionProps) => {
  const setRolePermission = useSetRolePermission()
  const groupedEntries = useMemo(() => Object.entries(groupPermissions(appPermissions)), [appPermissions])

  const handleRolePermissionChange = async (
    role: OpenKbRole,
    permission: AppPermission,
    enabled: boolean,
  ) => {
    if (!organisationId || !roleCanToggle(role)) return

    try {
      await setRolePermission.mutateAsync({
        organisation_id: organisationId,
        role_id: role.id,
        permission_code: permission.code,
        enabled,
      })
      toast.success('Role permission updated')
    } catch (error) {
      toast.error(error instanceof Error ? error.message : 'Failed to update role permission')
    }
  }

  return (
    <section className="rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)]">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--color-border)] px-4 py-3">
        <div className="flex items-center gap-2">
          <ShieldCheck className="h-4 w-4 text-[var(--color-muted-foreground)]" />
          <h2 className="text-sm font-semibold">Role permissions</h2>
        </div>
        <Badge variant="outline">{roles.length} roles</Badge>
      </div>

      {roles.length === 0 ? (
        <EmptyState title="No Open-KB roles" description="" />
      ) : (
        <div className="overflow-x-auto">
          <div className="min-w-[52rem]">
            <div className="grid border-b border-[var(--color-border)] bg-[var(--color-muted)]" style={{ gridTemplateColumns: `minmax(18rem,1fr) repeat(${roles.length}, minmax(8rem,0.45fr))` }}>
              <div className="px-4 py-3 text-xs font-semibold uppercase text-[var(--color-muted-foreground)]">Permission</div>
              {roles.map((role) => (
                <div key={role.id} className="px-3 py-3 text-center text-xs font-semibold uppercase text-[var(--color-muted-foreground)]">
                  {role.name}
                </div>
              ))}
            </div>

            {groupedEntries.map(([group, permissions]) => (
              <div key={group}>
                <div className="border-b border-[var(--color-border)] bg-[var(--color-background)] px-4 py-2 text-xs font-semibold uppercase text-[var(--color-muted-foreground)]">
                  {formatGroupLabel(group)}
                </div>
                {permissions.map((permission) => (
                  <div
                    key={permission.code}
                    className="grid min-h-14 border-b border-[var(--color-border)]"
                    style={{ gridTemplateColumns: `minmax(18rem,1fr) repeat(${roles.length}, minmax(8rem,0.45fr))` }}
                  >
                    <div className="min-w-0 px-4 py-3">
                      <div className="flex min-w-0 items-center gap-2">
                        <KeyRound className="h-3.5 w-3.5 shrink-0 text-[var(--color-muted-foreground)]" />
                        <span className="truncate text-sm font-medium">{permission.code}</span>
                      </div>
                      <div className="mt-1 line-clamp-1 text-xs text-[var(--color-muted-foreground)]">{permission.description}</div>
                    </div>
                    {roles.map((role) => {
                      const enabled = role.permission_codes.includes(permission.code)
                      const disabled = !canManageRoles || !roleCanToggle(role) || setRolePermission.isPending
                      return (
                        <div key={`${role.id}:${permission.code}`} className="flex items-center justify-center px-3 py-3">
                          <button
                            type="button"
                            className={cn(
                              'inline-flex h-8 w-12 items-center justify-center rounded-[var(--radius-md)] border text-xs font-medium',
                              enabled
                                ? 'border-[var(--color-primary)] bg-[var(--color-primary)] text-[var(--color-primary-foreground)]'
                                : 'border-[var(--color-border)] bg-[var(--color-background)] text-[var(--color-muted-foreground)]',
                              disabled ? 'cursor-not-allowed opacity-60' : 'hover:border-[var(--color-border-hover)]',
                            )}
                            disabled={disabled}
                            onClick={() => handleRolePermissionChange(role, permission, !enabled)}
                          >
                            {enabled ? 'On' : 'Off'}
                          </button>
                        </div>
                      )
                    })}
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      )}
    </section>
  )
}
