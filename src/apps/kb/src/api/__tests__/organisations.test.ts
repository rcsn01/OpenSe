import { describe, expect, it, vi } from 'vitest'
import { createKbTestClient } from './kbTestClient'
import { createOrganisationsModule } from '../organisations'
import { kbClient } from '../client'

// The production adapter's only logic is schema routing: organisation_members is
// public schema (plain supabase), teams is kb schema (db). Pin both routes.
vi.mock('../../supabaseClient', () => ({
  db: { from: vi.fn(() => 'routed-to-db') },
  supabase: { from: vi.fn(() => 'routed-to-supabase') },
}))

describe('kbClient schema routing', () => {
  it('routes public-schema tables to supabase and kb tables to db', () => {
    expect(kbClient.from('organisation_members')).toBe('routed-to-supabase')
    expect(kbClient.from('teams')).toBe('routed-to-db')
  })
})

describe('organisations concept', () => {
  it('fetch.userOpenKbOrganisations returns the seated organisations of the user', async () => {
    const client = createKbTestClient({
      tables: {
        organisations: [
          { id: 'org-1', name: 'Alpha' },
          { id: 'org-2', name: 'No Seats Co' },
        ],
        organisation_members: [
          { id: 'm1', org_id: 'org-1', user_id: 'u1', role: 'admin' },
          { id: 'm2', org_id: 'org-2', user_id: 'u1', role: 'member' },
          { id: 'm3', org_id: 'org-1', user_id: 'u2', role: 'member' },
          { id: 'm4', org_id: 'org-3', user_id: 'u1', role: 'member' },
        ],
        organisation_member_app_seats: [
          { id: 'seat1', org_member_id: 'm1', app_code: 'open-kb' },
          { id: 'seat4', org_member_id: 'm4', app_code: 'open-kb' },
        ],
      },
    })
    const organisations = createOrganisationsModule(client)

    const options = await organisations.fetch.userOpenKbOrganisations('u1')
    // m2 has no open-kb seat (!inner drops it); u2's rows are not the caller's;
    // m4's org is absent from organisations — falls back to org_id, unknown name.
    expect(options).toEqual([
      { id: 'org-1', name: 'Alpha' },
      { id: 'org-3', name: 'Unknown organisation' },
    ])
  })
})