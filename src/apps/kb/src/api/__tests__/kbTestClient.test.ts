import { describe, expect, it } from 'vitest'
import { createKbTestClient } from './kbTestClient'

const ORG = 'org-1'

describe('kbTestClient', () => {
  it('selects base columns with eq/is filters and ordered sorts', async () => {
    const client = createKbTestClient({
      tables: {
        states: [
          { id: 's2', organisation_id: ORG, name: 'In Progress', sort_order: 2, created_at: '2026-01-02', deleted_at: null },
          { id: 's1', organisation_id: ORG, name: 'Todo', sort_order: 1, created_at: '2026-01-01', deleted_at: null },
          { id: 's3', organisation_id: ORG, name: 'Done', sort_order: 3, created_at: '2026-01-03', deleted_at: '2026-01-04' },
          { id: 'other', organisation_id: 'org-2', name: 'Elsewhere', sort_order: 0, created_at: '2026-01-01', deleted_at: null },
        ],
      },
    })

    const rows = await client
      .from('states')
      .select('id, name, sort_order')
      .eq('organisation_id', ORG)
      .is('deleted_at', null)
      .order('sort_order', { ascending: true })

    expect((rows.data ?? []).map((row) => row.id)).toEqual(['s1', 's2'])
    expect(rows.data?.[0]).toEqual({ id: 's1', name: 'Todo', sort_order: 1 })
  })

  it('supports in, lt/gte/lte and or-clauses (eq/is/ilike)', async () => {
    const client = createKbTestClient({
      tables: {
        issues: [
          { id: 'i1', organisation_id: ORG, title: 'Fix login flow', target_date: '2026-01-01', deleted_at: null },
          { id: 'i2', organisation_id: ORG, title: 'Add dark mode', target_date: null, deleted_at: null },
          { id: 'i3', organisation_id: ORG, title: 'Fix navigation', target_date: '2026-06-01', deleted_at: null },
          { id: 'i4', organisation_id: ORG, title: 'Hoard results', target_date: null, deleted_at: null },
        ],
      },
    })

    const overdue = await client
      .from('issues')
      .select('id')
      .eq('organisation_id', ORG)
      .is('deleted_at', null)
      .lt('target_date', '2026-02-01')
      .is('completed_at', null)
    expect((overdue.data ?? []).map((row) => row.id)).toEqual(['i1'])

    const window = await client
      .from('issues')
      .select('id')
      .eq('organisation_id', ORG)
      .is('deleted_at', null)
      .gte('target_date', '2026-02-01')
      .lte('target_date', '2026-12-31')
    expect((window.data ?? []).map((row) => row.id)).toEqual(['i3'])

    const byIds = await client.from('issues').select('id').in('id', ['i2', 'i4'])
    expect((byIds.data ?? []).map((row) => row.id)).toEqual(['i2', 'i4'])

    const searched = await client
      .from('issues')
      .select('id')
      .eq('organisation_id', ORG)
      .is('deleted_at', null)
      .or('title.ilike.%fix%,description_text.ilike.%fix%')
    expect((searched.data ?? []).map((row) => row.id)).toEqual(['i1', 'i3'])

    const scoped = await client
      .from('issues')
      .select('id')
      .eq('organisation_id', ORG)
      .is('deleted_at', null)
      .or('project_id.eq.p1,project_id.is.null')
    expect((scoped.data ?? []).map((row) => row.id)).toEqual(['i1', 'i2', 'i3', 'i4'])
  })

  it('enforces single/maybeSingle row semantics with PGRST116 errors', async () => {
    const client = createKbTestClient({ tables: { issues: [{ id: 'i1', deleted_at: null }, { id: 'i2', deleted_at: null }] } })

    const many = await client.from('issues').select('id').single()
    expect(many.error?.code).toBe('PGRST116')
    expect(many.data).toBeNull()

    const one = await client.from('issues').select('id').eq('id', 'i1').single()
    expect(one.data).toEqual({ id: 'i1' })

    const none = await client.from('issues').select('id').eq('id', 'missing').maybeSingle()
    expect(none.data).toBeNull()
    expect(none.error).toBeNull()

    const maybeMany = await client.from('issues').select('id').maybeSingle()
    expect(maybeMany.error?.code).toBe('PGRST116')
  })

  it('inserts generate ids, project via select, and enforce live-only unique indexes', async () => {
    const client = createKbTestClient({
      tables: {
        issue_votes: [
          { id: 'v1', organisation_id: ORG, issue_id: 'i1', profile_id: 'p1', deleted_at: '2026-01-01' },
        ],
      },
      uniqueIndexes: { issue_votes: [['issue_id', 'profile_id']] },
    })

    // The seeded row is soft-deleted → live-only partial index does not conflict.
    const inserted = await client
      .from('issue_votes')
      .insert({ organisation_id: ORG, issue_id: 'i1', profile_id: 'p1' })
      .select('id, issue_id, profile_id')
      .single()
    expect(inserted.data?.issue_id).toBe('i1')
    expect(inserted.data?.id).toMatch(/^gen-\d+$/)
    expect(client.tables.issue_votes).toHaveLength(2)

    const conflict = await client
      .from('issue_votes')
      .insert({ organisation_id: ORG, issue_id: 'i1', profile_id: 'p1' })
      .select('id')
      .single()
    expect(conflict.error?.code).toBe('23505')
  })

  it('updates only matched rows in place, and delete removes them', async () => {
    const client = createKbTestClient({
      tables: {
        issue_reactions: [
          { id: 'r1', organisation_id: ORG, name: 'eyes', status: 'active', deleted_at: null },
          { id: 'r2', organisation_id: ORG, name: 'eyes', status: 'active', deleted_at: null },
        ],
      },
    })

    const update = await client
      .from('issue_reactions')
      .update({ deleted_at: '2026-02-01', status: 'deleted' })
      .eq('organisation_id', ORG)
      .eq('id', 'r1')
    expect(update.error).toBeNull()

    expect(client.tables.issue_reactions.find((row) => row.id === 'r1')).toMatchObject({
      deleted_at: '2026-02-01',
      status: 'deleted',
    })
    expect(client.tables.issue_reactions.find((row) => row.id === 'r2')).toMatchObject({ status: 'active' })

    await client.from('issue_reactions').delete().eq('id', 'r2')
    expect(client.tables.issue_reactions.map((row) => row.id)).toEqual(['r1'])
  })

  it('resolves declared to-one embeds and drops !inner parents without children', async () => {
    const client = createKbTestClient({
      tables: {
        issues: [
          { id: 'i1', organisation_id: ORG, project_id: 'p1', team_id: null, state_id: 's1', deleted_at: null },
          { id: 'i2', organisation_id: ORG, project_id: null, team_id: null, state_id: null, deleted_at: null },
        ],
        projects: [{ id: 'p1', name: 'Alpha', identifier: 'ALPHA' }],
        states: [{ id: 's1', organisation_id: ORG, project_id: 'p1', name: 'Todo', group_key: 'started', color: '#fff', sort_order: 1, is_default: true }],
      },
    })

    const rows = await client
      .from('issues')
      .select('id, project:projects(id, name, identifier), state:states(id, name)')
      .eq('organisation_id', ORG)
      .is('deleted_at', null)

    expect(rows.data?.find((row) => row.id === 'i1')?.project).toEqual({ id: 'p1', name: 'Alpha', identifier: 'ALPHA' })
    expect(rows.data?.find((row) => row.id === 'i1')?.state).toMatchObject({ id: 's1', name: 'Todo' })
    expect(rows.data?.find((row) => row.id === 'i2')?.project).toBeNull()
  })

  it('supports to-many !inner seats with embed-path filters and role ordering', async () => {
    const client = createKbTestClient({
      tables: {
        organisation_members: [
          { id: 'm1', org_id: ORG, user_id: 'u1', role: 'admin' },
          { id: 'm2', org_id: ORG, user_id: 'u2', role: 'member' },
        ],
        profiles: [
          { id: 'u1', email: 'a@x.dev', full_name: 'Ada', username: 'ada', avatar_url: null },
          { id: 'u2', email: 'b@x.dev', full_name: 'Bo', username: 'bo', avatar_url: null },
        ],
        organisation_member_app_seats: [
          { id: 'seat1', org_member_id: 'm1', app_code: 'open-kb' },
        ],
      },
    })

    const rows = await client
      .from('organisation_members')
      .select('user_id, role, profiles(id, full_name), organisation_member_app_seats!inner(app_code)')
      .eq('org_id', ORG)
      .eq('organisation_member_app_seats.app_code', 'open-kb')
      .order('role', { ascending: true })

    expect(rows.data).toHaveLength(1)
    expect(rows.data?.[0]).toEqual({
      user_id: 'u1',
      role: 'admin',
      profiles: { id: 'u1', full_name: 'Ada' },
      organisation_member_app_seats: [{ app_code: 'open-kb' }],
    })
  })

  it('throws on undeclared embeds instead of returning silently-null data', async () => {
    const client = createKbTestClient({ tables: { issues: [{ id: 'i1', deleted_at: null }] } })
    await expect(
      (async () => {
        await client.from('issues').select('id, mystery:unknown_table(id)').is('deleted_at', null)
      })(),
    ).rejects.toThrow('undeclared embed')
  })

  it('fakes storage upload, remove, and signed urls', async () => {
    const client = createKbTestClient()
    const file = new File(['hello'], 'hello.png', { type: 'image/png' })

    const upload = await client.storage.from('open-kb-assets').upload('org-1/p1/issues/i1/123-hello.png', file, {
      cacheControl: '3600',
      contentType: 'image/png',
      upsert: false,
    })
    expect(upload.error).toBeNull()
    expect(client.storageObjects['open-kb-assets/org-1/p1/issues/i1/123-hello.png']).toContain('type:image/png')

    const signed = await client.storage.from('open-kb-assets').createSignedUrl('org-1/p1/issues/i1/123-hello.png', 3600)
    expect(signed.data?.signedUrl).toBe('http://test/signed/open-kb-assets/org-1/p1/issues/i1/123-hello.png')

    const missing = await client.storage.from('open-kb-assets').createSignedUrl('nope.png', 3600)
    expect(missing.data).toBeNull()
    expect(missing.error?.message).toBe('Object not found')

    await client.storage.from('open-kb-assets').remove(['org-1/p1/issues/i1/123-hello.png'])
    expect(client.storageObjects['open-kb-assets/org-1/p1/issues/i1/123-hello.png']).toBeUndefined()
  })

  it('reports the seeded current user', async () => {
    const client = createKbTestClient({ currentUser: 'u1' })
    expect(await client.currentUser()).toBe('u1')

    const anonymous = createKbTestClient()
    expect(await anonymous.currentUser()).toBeNull()
  })

  it('returns exact counts and honours head selects', async () => {
    const client = createKbTestClient({
      tables: {
        issues: [
          { id: 'i1', organisation_id: ORG, deleted_at: null },
          { id: 'i2', organisation_id: ORG, deleted_at: null },
          { id: 'i3', organisation_id: ORG, deleted_at: '2026-01-01' },
          { id: 'i4', organisation_id: 'org-2', deleted_at: null },
        ],
      },
    })

    const head = await client
      .from('issues')
      .select('id', { count: 'exact', head: true })
      .eq('organisation_id', ORG)
      .is('deleted_at', null)
    expect(head.data).toBeNull()
    expect(head.count).toBe(2)

    const counted = await client
      .from('issues')
      .select('id', { count: 'exact' })
      .eq('organisation_id', ORG)
      .is('deleted_at', null)
    expect(counted.count).toBe(2)
    expect((counted.data ?? []).map((row) => row.id)).toEqual(['i1', 'i2'])

    const uncounted = await client
      .from('issues')
      .select('id')
      .eq('organisation_id', ORG)
      .is('deleted_at', null)
    expect(uncounted.count).toBeUndefined()

    const headOnly = await client.from('issues').select('id', { head: true }).eq('organisation_id', ORG)
    expect(headOnly.data).toBeNull()
    expect(headOnly.count).toBeUndefined()
  })

  it('upserts on declared onConflict indexes and throws on undeclared ones', async () => {
    const client = createKbTestClient({
      tables: {
        project_members: [
          { id: 'pm1', organisation_id: ORG, project_id: 'p1', profile_id: 'u1', role: 'member', deleted_at: null },
          { id: 'pm2', organisation_id: ORG, project_id: 'p1', profile_id: 'u2', role: 'member', deleted_at: null },
          { id: 'pm3', organisation_id: ORG, project_id: 'p2', profile_id: 'u1', role: 'member', deleted_at: '2026-01-01' },
        ],
      },
      uniqueIndexes: { project_members: [['project_id', 'profile_id']] },
    })

    const upsert = await client
      .from('project_members')
      .upsert({ organisation_id: ORG, project_id: 'p1', profile_id: 'u1', role: 'admin' }, { onConflict: 'project_id,profile_id' })
      .select('id, role')
      .single()
    expect(upsert.data?.role).toBe('admin')
    expect(upsert.data?.id).toMatch(/^gen-\d+$/)
    expect(client.tables.project_members).toHaveLength(3)
    expect(client.tables.project_members.filter((row) => row.project_id === 'p1' && row.profile_id === 'u1')).toHaveLength(1)

    // The live-only matcher does not touch soft-deleted duplicates — a real
    // total UNIQUE constraint would, so tests for such tables must not seed them.
    const revived = await client
      .from('project_members')
      .upsert({ organisation_id: ORG, project_id: 'p2', profile_id: 'u1', role: 'admin' }, { onConflict: 'project_id,profile_id' })
      .select('id')
      .single()
    expect(revived.error).toBeNull()
    expect(client.tables.project_members).toHaveLength(4)

    await expect(
      (async () => {
        await client.from('project_members').upsert({ id: 'x', organisation_id: ORG }, { onConflict: 'profile_id' }).select('id')
      })(),
    ).rejects.toThrow('undeclared unique index "profile_id"')
  })

  it('orders nulls per Postgres defaults and explicit nullsFirst', async () => {
    const client = createKbTestClient({
      tables: {
        issues: [
          { id: 'i1', organisation_id: ORG, target_date: '2026-01-02', deleted_at: null },
          { id: 'i2', organisation_id: ORG, target_date: null, deleted_at: null },
          { id: 'i3', organisation_id: ORG, target_date: '2026-01-01', deleted_at: null },
        ],
      },
    })

    // Postgres default: ASC → NULLS LAST
    const ascending = await client.from('issues').select('id').eq('organisation_id', ORG).order('target_date')
    expect((ascending.data ?? []).map((row) => row.id)).toEqual(['i3', 'i1', 'i2'])

    // Postgres default: DESC → NULLS FIRST
    const descending = await client
      .from('issues')
      .select('id')
      .eq('organisation_id', ORG)
      .order('target_date', { ascending: false })
    expect((descending.data ?? []).map((row) => row.id)).toEqual(['i2', 'i1', 'i3'])

    // Explicit nullsFirst overrides the direction default
    const nullsFirst = await client
      .from('issues')
      .select('id')
      .eq('organisation_id', ORG)
      .order('target_date', { ascending: true, nullsFirst: true })
    expect((nullsFirst.data ?? []).map((row) => row.id)).toEqual(['i2', 'i3', 'i1'])
  })

  it('serves seeded rpc handlers and throws on undeclared names', async () => {
    const client = createKbTestClient({
      rpcHandlers: {
        get_project_workflow_rules: (args) => ({ data: { echoed: args ?? null }, error: null }),
      },
      functions: {
        'public-board': (args) => ({ data: { echoed: args?.body ?? null }, error: null }),
      },
    })

    const rpc = await client.rpc('get_project_workflow_rules', { organisation_id: ORG, project_id: 'p1' })
    expect(rpc.data).toEqual({ echoed: { organisation_id: ORG, project_id: 'p1' } })

    const invoked = await client.functions.invoke('public-board', { body: { slug: 'alpha' } })
    expect(invoked.data).toEqual({ echoed: { slug: 'alpha' } })

    await expect(client.rpc('mystery_fn')).rejects.toThrow('undeclared rpc "mystery_fn"')
    await expect(client.functions.invoke('mystery-board')).rejects.toThrow('undeclared function "mystery-board"')
  })
})