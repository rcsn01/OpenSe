import { describe, expect, it } from 'vitest'
import { createKbTestClient } from '../../__tests__/kbTestClient'
import { issueKeys } from '../kbKeys'
import { createViewsModule } from '../concepts/views'

const ORG = 'org-1'

describe('views concept', () => {
  it('fetches live views newest first', async () => {
    const client = createKbTestClient({
      tables: {
        issue_views: [
          { id: 'v1', organisation_id: ORG, project_id: null, name: 'Old', title: 'Old', status: 'active', payload: {}, created_at: '2026-01-01', deleted_at: null },
          { id: 'v2', organisation_id: ORG, project_id: null, name: 'New', title: 'New', status: 'active', payload: {}, created_at: '2026-01-02', deleted_at: null },
          { id: 'v3', organisation_id: ORG, project_id: null, name: 'Gone', title: 'Gone', status: 'active', payload: {}, created_at: '2026-01-03', deleted_at: '2026-01-04' },
        ],
      },
    })
    const views = createViewsModule(client)

    expect((await views.fetch.all(ORG)).map((row) => row.id)).toEqual(['v2', 'v1'])
  })

  it('create trims name/title, stores filters/view payload and uses null for an empty project', async () => {
    const client = createKbTestClient({ tables: { issue_views: [] } })
    const views = createViewsModule(client)

    const view = await views.mutations.create({
      organisation_id: ORG,
      project_id: '',
      name: '  My View  ',
      filters: { priority: 'high' },
      view: 'list',
    })
    expect(view).toMatchObject({ organisation_id: ORG, project_id: null, name: 'My View', title: 'My View', status: 'active' })
    expect(view.payload).toEqual({ filters: { priority: 'high' }, view: 'list' })
    expect(views.invalidates.create({ organisation_id: ORG, project_id: null, name: 'x', filters: {}, view: 'list' })).toEqual([
      issueKeys.views(ORG),
    ])
  })
})