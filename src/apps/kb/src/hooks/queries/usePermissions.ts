import { useQuery } from '@tanstack/react-query'
import { kbClient } from '../../api/client'
import { createPermissionsModule } from '../../api/permissions'
import { permissionsKeys } from '../../api/permissions/kbKeys'

const permissionsModule = createPermissionsModule(kbClient)

// Hand-rolled: a one-argument query with a staleTime (bindQuery demands a second id).
export const useMyPermissions = (organisationId: string | null) =>
  useQuery({
    queryKey: permissionsKeys.all(organisationId),
    queryFn: () => permissionsModule.fetch.myPermissions(organisationId ?? ''),
    enabled: Boolean(organisationId),
    staleTime: 60_000,
  })