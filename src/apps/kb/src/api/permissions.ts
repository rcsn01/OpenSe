// My permissions (view my_permissions) — the caller's permission codes for one
// organisation (plan §3.7 recipe). The view is pre-filtered server-side: no
// deleted_at policy applies here.
import type { KbClient } from './client'
import { scoped, unwrap } from './runtime'

export const createPermissionsModule = (client: KbClient) => {
  const fetch = {
    myPermissions: async (organisationId: string): Promise<string[]> => {
      const rows = await unwrap(
        scoped(client.from('my_permissions').select('code'), organisationId).order('code', { ascending: true }),
      )
      return ((rows as Array<{ code: string }> | null) ?? []).map((row) => row.code)
    },
  }

  return { fetch }
}