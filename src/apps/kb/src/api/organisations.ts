// Organisation lookup (public-schema organisation_members + embedded
// organisations and app seats) — the caller's open-kb organisations
// (plan §3.7 recipe). Scopes by user_id, not organisation_id — no scoped() here.
import type { KbClient } from './client'
import { normalizeSingle, unwrap } from './runtime'
import type { OrganisationOption } from '../types'

type MembershipRow = {
  org_id: string
  organisations: { id: string; name: string } | { id: string; name: string }[] | null
}

export const createOrganisationsModule = (client: KbClient) => {
  const fetch = {
    userOpenKbOrganisations: async (userId: string): Promise<OrganisationOption[]> => {
      const rows = await unwrap(
        client
          .from('organisation_members')
          .select('org_id, organisations(id, name), organisation_member_app_seats!inner(app_code)')
          .eq('user_id', userId)
          .eq('organisation_member_app_seats.app_code', 'open-kb'),
      )

      return ((rows ?? []) as MembershipRow[])
        .map((row) => {
          const organisation = normalizeSingle(row.organisations)
          return {
            id: organisation?.id ?? row.org_id,
            name: organisation?.name ?? 'Unknown organisation',
          }
        })
        .filter((organisation) => Boolean(organisation.id))
    },
  }

  return { fetch }
}