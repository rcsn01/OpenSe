import { describe, expect, it, vi } from 'vitest'
import { createKbTestClient } from './kbTestClient'
import { buildTeamInsertPayload, buildTeamSlug, createTeamsModule } from '../teams'
import { teamKeys } from '../teams/kbKeys'
import { openKbLightPalette } from '../../lib/openKbColors'

const ORG = 'org-1'

describe('teams API helpers', () => {
  it('builds team creation payloads with a light metadata color', () => {
    vi.spyOn(Math, 'random').mockReturnValue(0)

    expect(buildTeamInsertPayload({
      organisation_id: 'org',
      name: ' Product Team ',
      description_text: ' Owns product ',
    })).toMatchObject({
      organisation_id: 'org',
      name: 'Product Team',
      slug: 'product-team',
      description_text: 'Owns product',
      status: 'active',
      metadata: { color: openKbLightPalette[0] },
    })

    vi.restoreAllMocks()
  })

  it('preserves supplied metadata and normalizes supplied colors', () => {
    expect(buildTeamInsertPayload({
      organisation_id: 'org',
      name: 'Design',
      metadata: { color: 'ABC', icon: 'paint' },
    }).metadata).toEqual({ color: '#aabbcc', icon: 'paint' })
  })

  it('slugs are trimmed, lowercased, dashed, and capped', () => {
    expect(buildTeamSlug('  Design & Research!! ')).toBe('design-research')
  })
})

describe('teams concept', () => {
  it('fetch.all returns live rows of the caller organisation in name order', async () => {
    const client = createKbTestClient({
      tables: {
        teams: [
          { id: 't2', organisation_id: ORG, name: 'Zeta', status: 'active', deleted_at: null },
          { id: 't1', organisation_id: ORG, name: 'Alpha', status: 'active', deleted_at: null },
          { id: 't3', organisation_id: ORG, name: 'Deleted', status: 'active', deleted_at: '2026-01-01' },
          { id: 'other', organisation_id: 'org-2', name: 'Elsewhere', status: 'active', deleted_at: null },
        ],
      },
    })
    const teams = createTeamsModule(client)

    const rows = await teams.fetch.all(ORG)
    expect(rows.map((row) => row.id)).toEqual(['t1', 't2'])
  })

  it('fetch.members embeds and normalizes member profiles, scoped to the team', async () => {
    const client = createKbTestClient({
      tables: {
        team_members: [
          { id: 'm1', organisation_id: ORG, team_id: 't1', profile_id: 'u1', created_at: '2026-01-01', deleted_at: null },
          { id: 'm2', organisation_id: ORG, team_id: 't2', profile_id: 'u2', created_at: '2026-01-02', deleted_at: null },
          { id: 'm3', organisation_id: ORG, team_id: 't1', profile_id: 'u3', created_at: '2026-01-03', deleted_at: '2026-01-04' },
          { id: 'm4', organisation_id: 'org-2', team_id: 't1', profile_id: 'u4', created_at: '2026-01-05', deleted_at: null },
        ],
        profiles: [
          { id: 'u1', email: 'a@x.dev', full_name: 'Ada', username: 'ada', avatar_url: null },
          { id: 'u2', email: 'b@x.dev', full_name: 'Bo', username: 'bo', avatar_url: null },
        ],
      },
    })
    const teams = createTeamsModule(client)

    const ofTeam = await teams.fetch.members(ORG, 't1')
    expect(ofTeam.map((row) => row.id)).toEqual(['m1'])
    expect(ofTeam[0].profile).toEqual({ id: 'u1', email: 'a@x.dev', full_name: 'Ada', username: 'ada', avatar_url: null })

    const ofOrg = await teams.fetch.members(ORG)
    expect(ofOrg.map((row) => row.id)).toEqual(['m1', 'm2'])
  })

  it('delete soft-deletes via the map — status untouched', async () => {
    const client = createKbTestClient({
      tables: {
        teams: [
          { id: 't1', organisation_id: ORG, name: 'Alpha', status: 'active', deleted_at: null },
          { id: 't2', organisation_id: 'org-2', name: 'Elsewhere', status: 'active', deleted_at: null },
        ],
      },
    })
    const teams = createTeamsModule(client)

    await teams.mutations.delete({ organisationId: ORG, teamId: 't1' })

    const deleted = client.tables.teams.find((row) => row.id === 't1')
    expect(deleted?.deleted_at).not.toBeNull()
    expect(deleted?.status).toBe('active')
    expect(client.tables.teams.find((row) => row.id === 't2')?.deleted_at).toBeNull()
  })

  it('removeMember soft-deletes the matched member row only', async () => {
    const client = createKbTestClient({
      tables: {
        team_members: [
          { id: 'm1', organisation_id: ORG, team_id: 't1', profile_id: 'u1', deleted_at: null },
          { id: 'm2', organisation_id: ORG, team_id: 't1', profile_id: 'u2', deleted_at: null },
        ],
      },
    })
    const teams = createTeamsModule(client)

    await teams.mutations.removeMember({ organisationId: ORG, memberId: 'm1' })

    expect(client.tables.team_members.find((row) => row.id === 'm1')?.deleted_at).not.toBeNull()
    expect(client.tables.team_members.find((row) => row.id === 'm2')?.deleted_at).toBeNull()
  })

  it('addMember returns the embedded profile and conflicts against the unique index', async () => {
    const client = createKbTestClient({
      tables: {
        team_members: [
          { id: 'm1', organisation_id: ORG, team_id: 't1', profile_id: 'u1', deleted_at: '2026-01-01' },
        ],
        profiles: [{ id: 'u2', email: 'b@x.dev', full_name: 'Bo', username: 'bo', avatar_url: null }],
      },
      // The schema's partial unique index (migration 20260629090000): live rows only.
      uniqueIndexes: { team_members: [['team_id', 'profile_id']] },
    })
    const teams = createTeamsModule(client)

    // The soft-deleted member does not conflict — live-only index.
    const revived = await teams.mutations.addMember({ organisation_id: ORG, team_id: 't1', profile_id: 'u1' })
    expect(revived.profile_id).toBe('u1')

    const added = await teams.mutations.addMember({ organisation_id: ORG, team_id: 't1', profile_id: 'u2' })
    expect(added.profile).toEqual({ id: 'u2', email: 'b@x.dev', full_name: 'Bo', username: 'bo', avatar_url: null })

    await expect(
      teams.mutations.addMember({ organisation_id: ORG, team_id: 't1', profile_id: 'u2' }),
    ).rejects.toMatchObject({ code: '23505' })
  })

  it('invalidates return exactly the arrays the hooks invalidated before the migration', () => {
    const client = createKbTestClient()
    const teams = createTeamsModule(client)

    expect(teams.invalidates.create({ organisation_id: ORG, name: 'T' })).toEqual([['open-kb', 'teams', ORG]])

    expect(teams.invalidates.update({ id: 't1', organisation_id: ORG })).toEqual([
      ['open-kb', 'teams', ORG],
      ['open-kb', 'projects', ORG],
    ])

    expect(teams.invalidates.delete({ organisationId: ORG, teamId: 't1' })).toEqual([
      ['open-kb', 'teams', ORG],
      ['open-kb', 'projects', ORG],
    ])

    expect(teams.invalidates.addMember({ organisation_id: ORG, team_id: 't1', profile_id: 'u1' })).toEqual([
      ['open-kb', 'teams', ORG, 'members', 't1'],
      ['open-kb', 'teams', ORG, 'members', 'all'],
    ])

    expect(teams.invalidates.removeMember({ organisationId: ORG, memberId: 'm1' })).toEqual([
      ['open-kb', 'teams', ORG, 'members'],
    ])
  })

  it('teamKeys members sweep is the prefix of every members key', () => {
    expect(teamKeys.membersRoot(ORG)).toEqual(['open-kb', 'teams', ORG, 'members'])
  })
})