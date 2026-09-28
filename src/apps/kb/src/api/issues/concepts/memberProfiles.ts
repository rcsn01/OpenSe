// Organisation member profiles for the open-kb app seat (plan §4: memberProfiles concept).
// organisation_members lives in the public schema and scopes by org_id, not organisation_id —
// the client seam routes it to the default-schema client.
import type { OpenKbProfile, OrganisationMemberProfile } from '../../../types'
import type { KbClient, KbRow } from '../../client'
import { normalizeSingle, unwrap } from '../../runtime'

interface MemberRow {
  user_id: string
  role: string
  profiles: OpenKbProfile | OpenKbProfile[] | null
}

const toMemberRow = (row: KbRow): MemberRow => row as unknown as MemberRow

export const createMemberProfilesModule = (client: KbClient) => {
  const fetch = {
    all: async (organisationId: string): Promise<OrganisationMemberProfile[]> => {
      const rows = (await unwrap(
        client
          .from('organisation_members')
          .select(
            'user_id, role, profiles(id, email, full_name, username, avatar_url), organisation_member_app_seats!inner(app_code)',
          )
          .eq('org_id', organisationId)
          .eq('organisation_member_app_seats.app_code', 'open-kb')
          .order('role', { ascending: true }),
      )).map(toMemberRow)

      return rows
        .map((row) => {
          const profile = normalizeSingle(row.profiles)
          return profile
            ? {
                profile_id: row.user_id,
                role: row.role,
                profile,
              }
            : null
        })
        .filter((row): row is OrganisationMemberProfile => Boolean(row))
    },
  }

  return { fetch }
}