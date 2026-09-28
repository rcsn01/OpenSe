import { describe, expect, it } from 'vitest'
import { createKbTestClient } from './kbTestClient'
import { createPersonalModule } from '../personal'
import type { PersonalItemInput } from '../personal'

const ORG = 'org-1'

const visitInput = (overrides: Partial<PersonalItemInput> = {}): PersonalItemInput => ({
  organisationId: ORG,
  profileId: 'u1',
  kind: 'project',
  projectId: 'p1',
  title: ' Alpha ',
  route: '/projects/p1',
  identifier: 'ALPHA',
  ...overrides,
})

describe('personal concept', () => {
  it('fetch.favorites scopes to org+profile, live rows, newest first', async () => {
    const client = createKbTestClient({
      tables: {
        user_favorites: [
          { id: 'f1', organisation_id: ORG, profile_id: 'u1', name: 'project', project_id: 'p1', title: 'Old', status: 'active', created_at: '2026-01-01', deleted_at: null },
          { id: 'f2', organisation_id: ORG, profile_id: 'u1', name: 'project', project_id: 'p2', title: 'New', status: 'active', created_at: '2026-01-02', deleted_at: null },
          { id: 'f3', organisation_id: ORG, profile_id: 'u1', name: 'project', project_id: 'p3', title: 'Deleted', status: 'active', created_at: '2026-01-03', deleted_at: '2026-01-04' },
          { id: 'f4', organisation_id: ORG, profile_id: 'u2', name: 'project', project_id: 'p4', title: 'Other profile', status: 'active', created_at: '2026-01-05', deleted_at: null },
          { id: 'f5', organisation_id: 'org-2', profile_id: 'u1', name: 'project', project_id: 'p5', title: 'Other org', status: 'active', created_at: '2026-01-06', deleted_at: null },
        ],
      },
    })
    const personal = createPersonalModule(client)

    const rows = await personal.fetch.favorites({ organisationId: ORG, profileId: 'u1' })
    expect(rows.map((row) => row.id)).toEqual(['f2', 'f1'])
  })

  it('fetch.recent orders by updated_at (nulls last) then created_at, capped at 20', async () => {
    const rows = Array.from({ length: 25 }, (_, index) => ({
      id: `v${index}`,
      organisation_id: ORG,
      profile_id: 'u1',
      name: 'project',
      project_id: `p${index}`,
      title: `Visit ${index}`,
      status: 'active',
      updated_at: index % 2 === 0 ? `2026-01-${String(index + 1).padStart(2, '0')}` : null,
      created_at: `2026-01-${String(index + 1).padStart(2, '0')}`,
      deleted_at: null,
    }))
    const client = createKbTestClient({ tables: { user_recent_visits: rows } })
    const personal = createPersonalModule(client)

    const visits = await personal.fetch.recent({ organisationId: ORG, profileId: 'u1' })
    expect(visits).toHaveLength(20)
    expect(visits[0].id).toBe('v24')
    // nullsFirst:false puts every null-updated row after the dated ones; the
    // secondary created_at order breaks ties within each group.
    expect(visits[1].id).toBe('v22')
    expect(visits[13].id).toBe('v23')
    expect(visits[14].id).toBe('v21')
  })

  it('addFavorite returns the existing live favorite without inserting', async () => {
    const client = createKbTestClient({
      tables: {
        user_favorites: [
          { id: 'f1', organisation_id: ORG, profile_id: 'u1', name: 'project', project_id: 'p1', title: 'Existing', status: 'active', created_at: '2026-01-01', deleted_at: null },
        ],
      },
    })
    const personal = createPersonalModule(client)

    const favorite = await personal.mutations.addFavorite(visitInput())
    expect(favorite.id).toBe('f1')
    expect(client.tables.user_favorites).toHaveLength(1)
  })

  it('addFavorite inserts the trimmed payload for a new favorite', async () => {
    const client = createKbTestClient({ tables: { user_favorites: [] } })
    const personal = createPersonalModule(client)

    const favorite = await personal.mutations.addFavorite(
      visitInput({ description: ' Work stuff ', route: '/projects/p1', identifier: 'ALPHA' }),
    )
    expect(favorite.title).toBe('Alpha')
    expect(favorite.status).toBe('active')
    expect(client.tables.user_favorites).toHaveLength(1)
    expect(client.tables.user_favorites[0]).toMatchObject({
      organisation_id: ORG,
      profile_id: 'u1',
      name: 'project',
      project_id: 'p1',
      title: 'Alpha',
      description_text: 'Work stuff',
      status: 'active',
      // payload.description keeps the raw input — only description_text is trimmed.
      payload: { route: '/projects/p1', identifier: 'ALPHA', description: ' Work stuff ' },
    })
  })

  it('removeFavorite soft-deletes via the map — status: deleted, matched row only', async () => {
    const client = createKbTestClient({
      tables: {
        user_favorites: [
          { id: 'f1', organisation_id: ORG, profile_id: 'u1', name: 'project', status: 'active', deleted_at: null },
          { id: 'f2', organisation_id: 'org-2', profile_id: 'u1', name: 'project', status: 'active', deleted_at: null },
        ],
      },
    })
    const personal = createPersonalModule(client)

    await personal.mutations.removeFavorite({ organisationId: ORG, favoriteId: 'f1' })

    expect(client.tables.user_favorites.find((row) => row.id === 'f1')).toMatchObject({
      status: 'deleted',
      deleted_at: expect.any(String),
    })
    expect(client.tables.user_favorites.find((row) => row.id === 'f2')?.deleted_at).toBeNull()
  })

  it('recordRecentVisit updates the existing visit in place, or inserts a new one', async () => {
    const client = createKbTestClient({
      tables: {
        user_recent_visits: [
          { id: 'v1', organisation_id: ORG, profile_id: 'u1', name: 'project', project_id: 'p1', title: 'Stale title', description_text: null, status: 'active', payload: null, updated_at: '2026-01-01', created_at: '2026-01-01', deleted_at: null },
        ],
      },
    })
    const personal = createPersonalModule(client)

    const updated = await personal.mutations.recordRecentVisit(
      visitInput({ title: ' Fresh title ', route: '/projects/p1', identifier: 'ALPHA' }),
    )
    expect(updated.id).toBe('v1')
    expect(updated.title).toBe('Fresh title')
    expect(client.tables.user_recent_visits).toHaveLength(1)
    expect(client.tables.user_recent_visits[0]).toMatchObject({ title: 'Fresh title', project_id: 'p1' })

    const inserted = await personal.mutations.recordRecentVisit(
      visitInput({ projectId: 'p2', title: 'New project', route: '/projects/p2' }),
    )
    expect(inserted.id).not.toBe('v1')
    expect(client.tables.user_recent_visits).toHaveLength(2)
  })

  it('invalidates return exactly the arrays the hooks invalidated before the migration', () => {
    const client = createKbTestClient()
    const personal = createPersonalModule(client)
    const input = visitInput()

    expect(personal.invalidates.addFavorite(input)).toEqual([['open-kb', 'personal', ORG, 'u1', 'favorites']])

    expect(personal.invalidates.removeFavorite({ organisationId: ORG, favoriteId: 'f1' })).toEqual([
      ['open-kb', 'personal', ORG],
    ])

    expect(personal.invalidates.recordRecentVisit(input)).toEqual([['open-kb', 'personal', ORG, 'u1', 'recent']])
  })
})