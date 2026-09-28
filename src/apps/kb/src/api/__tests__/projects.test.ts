import { describe, expect, it } from 'vitest'
import { createKbTestClient } from './kbTestClient'
import { createProjectsModule, defaultProjectTabsForProject } from '../projects'
import { defaultProjectTabKeys } from '../../lib/projectTabs'

const ORG = 'org-1'

describe('projects concept', () => {
  it('fetch.all scopes to org, live rows, sort_order then newest created', async () => {
    const client = createKbTestClient({
      tables: {
        projects: [
          { id: 'p1', organisation_id: ORG, team_id: 't1', name: 'Alpha', identifier: 'ALPHA', sort_order: 1, created_at: '2026-01-02', deleted_at: null },
          { id: 'p2', organisation_id: ORG, team_id: null, name: 'Beta', identifier: 'BETA', sort_order: 1, created_at: '2026-01-03', deleted_at: null },
          { id: 'p3', organisation_id: ORG, team_id: null, name: 'Deleted', identifier: 'GONE', sort_order: 0, created_at: '2026-01-01', deleted_at: '2026-01-02' },
          { id: 'p4', organisation_id: 'org-2', team_id: null, name: 'Elsewhere', identifier: 'ELSE', sort_order: 0, created_at: '2026-01-01', deleted_at: null },
        ],
        teams: [{ id: 't1', name: 'Product', slug: 'product', status: 'active', metadata: {} }],
      },
    })
    const projects = createProjectsModule(client)

    const rows = await projects.fetch.all(ORG)
    expect(rows.map((row) => row.id)).toEqual(['p2', 'p1'])
    expect(rows[1].team).toMatchObject({ id: 't1', name: 'Product' })
    expect(rows[0].team).toBeNull()
  })

  it('fetch.byId returns the project or throws PGRST116 when missing', async () => {
    const client = createKbTestClient({
      tables: {
        projects: [{ id: 'p1', organisation_id: ORG, team_id: null, name: 'Alpha', identifier: 'ALPHA', deleted_at: null }],
      },
    })
    const projects = createProjectsModule(client)

    const project = await projects.fetch.byId(ORG, 'p1')
    expect(project.name).toBe('Alpha')

    await expect(projects.fetch.byId(ORG, 'missing')).rejects.toMatchObject({ code: 'PGRST116' })
  })

  it('fetch.summary counts live org rows through head selects', async () => {
    const client = createKbTestClient({
      tables: {
        projects: [
          { id: 'p1', organisation_id: ORG, deleted_at: null },
          { id: 'p2', organisation_id: ORG, deleted_at: '2026-01-01' },
          { id: 'p3', organisation_id: 'org-2', deleted_at: null },
        ],
        issues: [{ id: 'i1', organisation_id: ORG, deleted_at: null }],
        cycles: [],
        modules: [],
      },
    })
    const projects = createProjectsModule(client)

    const summary = await projects.fetch.summary(ORG)
    expect(summary).toEqual({ project_count: 1, issue_count: 1, cycle_count: 0, module_count: 0 })
  })

  it('fetch.members scopes to org+project, orders by role then created_at, embeds profiles', async () => {
    const client = createKbTestClient({
      tables: {
        project_members: [
          { id: 'm2', organisation_id: ORG, project_id: 'p1', profile_id: 'u2', role: 'member', created_at: '2026-01-02', deleted_at: null },
          { id: 'm1', organisation_id: ORG, project_id: 'p1', profile_id: 'u1', role: 'admin', created_at: '2026-01-01', deleted_at: null },
          { id: 'm3', organisation_id: ORG, project_id: 'p1', profile_id: 'u3', role: 'member', created_at: '2026-01-03', deleted_at: '2026-01-04' },
          { id: 'm4', organisation_id: ORG, project_id: 'p2', profile_id: 'u1', role: 'member', created_at: '2026-01-01', deleted_at: null },
          { id: 'm5', organisation_id: 'org-2', project_id: 'p1', profile_id: 'u1', role: 'member', created_at: '2026-01-01', deleted_at: null },
        ],
        profiles: [{ id: 'u1', email: 'a@x.dev', full_name: 'Ada', username: 'ada', avatar_url: null }],
      },
    })
    const projects = createProjectsModule(client)

    const members = await projects.fetch.members(ORG, 'p1')
    expect(members.map((row) => row.id)).toEqual(['m1', 'm2'])
    expect(members[0].profile).toEqual({ id: 'u1', email: 'a@x.dev', full_name: 'Ada', username: 'ada', avatar_url: null })
  })

  it('upsertMember replaces the conflicting row against the declared index', async () => {
    const client = createKbTestClient({
      tables: {
        project_members: [
          { id: 'm1', organisation_id: ORG, project_id: 'p1', profile_id: 'u1', role: 'member', deleted_at: null },
          { id: 'm2', organisation_id: ORG, project_id: 'p1', profile_id: 'u2', role: 'member', deleted_at: null },
        ],
        profiles: [],
      },
      // Total UNIQUE (project_id, profile_id): no soft-deleted duplicates seeded —
      // the adapter's conflict matcher is live-only.
      uniqueIndexes: { project_members: [['project_id', 'profile_id']] },
    })
    const projects = createProjectsModule(client)

    const promoted = await projects.mutations.upsertMember({
      organisation_id: ORG,
      project_id: 'p1',
      profile_id: 'u1',
      role: 'admin',
    })
    expect(promoted.role).toBe('admin')
    expect(client.tables.project_members).toHaveLength(2)
    expect(client.tables.project_members.filter((row) => row.profile_id === 'u1')).toHaveLength(1)
    expect(client.tables.project_members.find((row) => row.profile_id === 'u1')).toMatchObject({
      role: 'admin',
      deleted_at: null,
    })

    const added = await projects.mutations.upsertMember({
      organisation_id: ORG,
      project_id: 'p1',
      profile_id: 'u3',
      role: 'member',
    })
    expect(added.id).not.toBe('m1')
    expect(client.tables.project_members).toHaveLength(3)
  })

  it('removeMember soft-deletes via the map — deleted_at only, matched row only', async () => {
    const client = createKbTestClient({
      tables: {
        project_members: [
          { id: 'm1', organisation_id: ORG, project_id: 'p1', profile_id: 'u1', role: 'member', deleted_at: null },
          { id: 'm2', organisation_id: 'org-2', project_id: 'p1', profile_id: 'u1', role: 'member', deleted_at: null },
        ],
      },
    })
    const projects = createProjectsModule(client)

    await projects.mutations.removeMember({ organisationId: ORG, memberId: 'm1' })

    const removed = client.tables.project_members.find((row) => row.id === 'm1')
    expect(removed?.deleted_at).toEqual(expect.any(String))
    expect('status' in (removed ?? {})).toBe(false)
    expect(client.tables.project_members.find((row) => row.id === 'm2')?.deleted_at).toBeNull()
  })

  it('the tabs trio: defaults when empty, add/update/remove with the fail-fast match', async () => {
    const client = createKbTestClient({ tables: { project_tabs: [] } })
    const projects = createProjectsModule(client)

    const defaults = await projects.fetch.tabs(ORG, 'p1')
    expect(defaults.map((row) => row.tab_key)).toEqual(defaultProjectTabKeys)
    expect(defaults[0]).toMatchObject({ id: `default-p1-${defaultProjectTabKeys[0]}`, organisation_id: ORG, project_id: 'p1' })
    expect(defaultProjectTabsForProject(ORG, 'p1')).toHaveLength(defaultProjectTabKeys.length)

    const added = await projects.mutations.addTab({
      organisation_id: ORG,
      project_id: 'p1',
      tab_key: 'custom',
      label: '  Custom  ',
      sort_order: 50,
    })
    expect(added.label).toBe('Custom')

    const renamed = await projects.mutations.updateTab({
      id: added.id,
      organisation_id: ORG,
      project_id: 'p1',
      label: ' Renamed ',
      sort_order: 60,
    })
    expect(renamed.label).toBe('Renamed')
    expect(renamed.sort_order).toBe(60)

    await projects.mutations.removeTab({ id: added.id, organisation_id: ORG, project_id: 'p1' })
    expect(client.tables.project_tabs[0].deleted_at).toEqual(expect.any(String))

    // The select-back makes a non-matching removal loud (PGRST116, not a silent no-op).
    await expect(
      projects.mutations.removeTab({ id: 'missing', organisation_id: ORG, project_id: 'p1' }),
    ).rejects.toMatchObject({ code: 'PGRST116' })
  })

  it('invalidates return exactly the arrays the hooks invalidated before the migration', () => {
    const client = createKbTestClient()
    const projects = createProjectsModule(client)

    expect(projects.invalidates.create({ organisation_id: ORG, name: 'Alpha', identifier: 'ALPHA' })).toEqual([
      ['open-kb', 'projects', ORG],
      ['open-kb', 'project-summary', ORG],
    ])

    expect(projects.invalidates.update({ id: 'p1', organisation_id: ORG, name: 'Renamed' })).toEqual([
      ['open-kb', 'projects', ORG],
    ])

    expect(
      projects.invalidates.upsertMember({ organisation_id: ORG, project_id: 'p1', profile_id: 'u1', role: 'admin' }),
    ).toEqual([['open-kb', 'projects', ORG, 'members', 'p1']])

    expect(projects.invalidates.removeMember({ organisationId: ORG, memberId: 'm1' })).toEqual([
      ['open-kb', 'projects', ORG, 'members'],
    ])

    expect(
      projects.invalidates.addTab({ organisation_id: ORG, project_id: 'p1', tab_key: 'custom', label: 'Custom' }),
    ).toEqual([['open-kb', 'projects', ORG, 'tabs', 'p1']])

    expect(projects.invalidates.updateTab({ id: 't1', organisation_id: ORG, project_id: 'p1' })).toEqual([
      ['open-kb', 'projects', ORG, 'tabs', 'p1'],
    ])

    expect(projects.invalidates.removeTab({ id: 't1', organisation_id: ORG, project_id: 'p1' })).toEqual([
      ['open-kb', 'projects', ORG, 'tabs', 'p1'],
    ])
  })
})