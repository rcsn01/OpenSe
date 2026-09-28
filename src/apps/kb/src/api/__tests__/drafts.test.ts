import { describe, expect, it } from 'vitest'
import { createKbTestClient } from './kbTestClient'
import { createDraftsModule } from '../drafts'

const ORG = 'org-1'

const draftRow = (overrides: Record<string, unknown> = {}) => ({
  id: 'd1',
  organisation_id: ORG,
  project_id: 'p1',
  profile_id: 'u1',
  title: 'Ship it',
  description_json: null,
  description_html: null,
  description_text: null,
  status: 'draft',
  payload: { priority: 'high', state_id: null, team_id: null, estimate_point_id: null, start_date: null, target_date: null },
  created_at: '2026-01-01',
  updated_at: null,
  deleted_at: null,
  ...overrides,
})

describe('drafts concept', () => {
  it('fetch.list scopes to org+profile, live rows, most recently touched first', async () => {
    const client = createKbTestClient({
      tables: {
        draft_issues: [
          draftRow({ id: 'd2', title: 'Second', updated_at: '2026-01-02' }),
          draftRow({ id: 'd1', title: 'First', updated_at: '2026-01-05' }),
          draftRow({ id: 'd3', title: 'Null updated', updated_at: null }),
          draftRow({ id: 'd4', title: 'Deleted', updated_at: '2026-01-06', deleted_at: '2026-01-07' }),
          draftRow({ id: 'd5', title: 'Other profile', profile_id: 'u2' }),
          draftRow({ id: 'd6', title: 'Other org', organisation_id: 'org-2' }),
        ],
        projects: [{ id: 'p1', name: 'Alpha', identifier: 'ALPHA' }],
      },
    })
    const drafts = createDraftsModule(client)

    const rows = await drafts.fetch.list({ organisationId: ORG, profileId: 'u1' })
    expect(rows.map((row) => row.id)).toEqual(['d1', 'd2', 'd3'])
    expect(rows[0].project).toEqual({ id: 'p1', name: 'Alpha', identifier: 'ALPHA' })
  })

  it('fetch.byId returns the embedded draft or throws PGRST116 when missing', async () => {
    const client = createKbTestClient({
      tables: {
        draft_issues: [draftRow()],
        projects: [{ id: 'p1', name: 'Alpha', identifier: 'ALPHA' }],
      },
    })
    const drafts = createDraftsModule(client)

    const draft = await drafts.fetch.byId({ organisationId: ORG, draftId: 'd1' })
    expect(draft.title).toBe('Ship it')
    expect(draft.project?.identifier).toBe('ALPHA')

    await expect(drafts.fetch.byId({ organisationId: ORG, draftId: 'missing' })).rejects.toMatchObject({
      code: 'PGRST116',
    })
  })

  it('create trims the copy and defaults the payload', async () => {
    const client = createKbTestClient({ tables: { draft_issues: [] } })
    const drafts = createDraftsModule(client)

    const draft = await drafts.mutations.create({
      organisation_id: ORG,
      project_id: 'p1',
      profile_id: 'u1',
      title: '  New draft  ',
      description_text: '  Body  ',
    })
    expect(draft.title).toBe('New draft')
    expect(draft.status).toBe('draft')
    expect(draft.payload).toEqual({
      priority: 'none',
      state_id: null,
      team_id: null,
      estimate_point_id: null,
      start_date: null,
      target_date: null,
    })
  })

  it('update rewrites the payload and resets the status to draft', async () => {
    const client = createKbTestClient({ tables: { draft_issues: [draftRow()] } })
    const drafts = createDraftsModule(client)

    const draft = await drafts.mutations.update({
      id: 'd1',
      organisation_id: ORG,
      title: '  Renamed  ',
      payload: { priority: 'urgent' },
    })
    expect(draft.title).toBe('Renamed')
    expect(draft.status).toBe('draft')
    expect(draft.payload.priority).toBe('urgent')
    expect(draft.payload.state_id).toBeNull()
  })

  it('delete soft-deletes via the map with the status override', async () => {
    const client = createKbTestClient({ tables: { draft_issues: [draftRow()] } })
    const drafts = createDraftsModule(client)

    await drafts.mutations.delete({ organisationId: ORG, draftId: 'd1' })
    expect(client.tables.draft_issues[0]).toMatchObject({ status: 'deleted', deleted_at: expect.any(String) })

    await drafts.mutations.delete({
      organisationId: ORG,
      draftId: 'd1',
      status: 'published',
    })
    expect(client.tables.draft_issues[0]).toMatchObject({ status: 'published' })
  })

  it('publish composes the issue concept and flips the draft to published', async () => {
    const client = createKbTestClient({
      tables: {
        draft_issues: [draftRow()],
        projects: [{ id: 'p1', name: 'Alpha', identifier: 'ALPHA' }],
      },
    })
    const drafts = createDraftsModule(client)

    const issue = await drafts.mutations.publish({ organisationId: ORG, draftId: 'd1' })
    expect(issue.title).toBe('Ship it')
    expect(issue.priority).toBe('high')
    expect(issue.project_id).toBe('p1')

    expect(client.tables.issues).toHaveLength(1)
    expect(client.tables.issues[0]).toMatchObject({ title: 'Ship it', priority: 'high' })
    expect(client.tables.issue_activities).toHaveLength(1)
    expect(client.tables.draft_issues[0]).toMatchObject({ status: 'published', deleted_at: expect.any(String) })
  })

  it('invalidates return exactly the arrays the hooks invalidated before the migration', () => {
    const client = createKbTestClient()
    const drafts = createDraftsModule(client)

    expect(drafts.invalidates.create({ organisation_id: ORG, project_id: 'p1', profile_id: 'u1', title: 'T' })).toEqual([
      ['open-kb', 'draft-issues', ORG, 'u1'],
    ])

    expect(drafts.invalidates.update({ id: 'd1', organisation_id: ORG }, draftRow() as never)).toEqual([
      ['open-kb', 'draft-issues', ORG],
    ])

    expect(drafts.invalidates.delete({ organisationId: ORG, draftId: 'd1' })).toEqual([
      ['open-kb', 'draft-issues', ORG],
    ])

    expect(drafts.invalidates.publish({ organisationId: ORG, draftId: 'd1' })).toEqual([
      ['open-kb', 'draft-issues', ORG],
      ['open-kb', 'issues', ORG],
      ['open-kb', 'project-summary', ORG],
    ])
  })
})