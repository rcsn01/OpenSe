import { describe, expect, it } from 'vitest'
import { createKbTestClient } from '../../__tests__/kbTestClient'
import { createMemberProfilesModule } from '../concepts/memberProfiles'

const ORG = 'org-1'

describe('memberProfiles concept', () => {
  it('returns only org members with an open-kb seat and a profile, ordered by role', async () => {
    const client = createKbTestClient({
      tables: {
        organisation_members: [
          { id: 'm1', org_id: ORG, user_id: 'u1', role: 'member' },
          { id: 'm2', org_id: ORG, user_id: 'u2', role: 'admin' },
          { id: 'm3', org_id: ORG, user_id: 'u3', role: 'guest' },
          { id: 'm4', org_id: 'org-2', user_id: 'u4', role: 'admin' },
        ],
        profiles: [
          { id: 'u1', email: 'u1@x.dev', full_name: 'One', username: 'one', avatar_url: null },
          { id: 'u2', email: 'u2@x.dev', full_name: 'Two', username: 'two', avatar_url: null },
          { id: 'u3', email: 'u3@x.dev', full_name: 'Three', username: 'three', avatar_url: null },
          { id: 'u4', email: 'u4@x.dev', full_name: 'Four', username: 'four', avatar_url: null },
        ],
        organisation_member_app_seats: [
          { id: 'seat1', org_member_id: 'm1', app_code: 'open-kb' },
          { id: 'seat2', org_member_id: 'm2', app_code: 'open-kb' },
          { id: 'seat3', org_member_id: 'm3', app_code: 'other-app' },
          { id: 'seat4', org_member_id: 'm4', app_code: 'open-kb' },
        ],
      },
    })
    const memberProfiles = createMemberProfilesModule(client)

    const rows = await memberProfiles.fetch.all(ORG)
    expect(rows.map((row) => row.profile_id)).toEqual(['u2', 'u1'])
    expect(rows[0]).toMatchObject({ role: 'admin', profile: { full_name: 'Two' } })
  })
})