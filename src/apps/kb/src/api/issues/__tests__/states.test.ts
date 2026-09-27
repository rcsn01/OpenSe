import { describe, expect, it } from 'vitest'
import { createKbTestClient } from '../../__tests__/kbTestClient'
import { createStatesModule } from '../concepts/states'

const ORG = 'org-1'

describe('states concept', () => {
  it('fetch orders by sort_order then created_at and includes project/global states', async () => {
    const client = createKbTestClient({
      tables: {
        states: [
          { id: 's2', organisation_id: ORG, project_id: 'p1', name: 'Started', group_key: 'started', color: '#aaa', sort_order: 1, is_default: false, created_at: '2026-01-02', deleted_at: null },
          { id: 's1', organisation_id: ORG, project_id: null, name: 'Backlog', group_key: 'backlog', color: '#bbb', sort_order: 1, is_default: true, created_at: '2026-01-01', deleted_at: null },
          { id: 's3', organisation_id: ORG, project_id: 'p2', name: 'Other', group_key: 'started', color: '#ccc', sort_order: 2, is_default: false, created_at: '2026-01-01', deleted_at: null },
        ],
      },
    })
    const states = createStatesModule(client)

    const rows = await states.fetch.all(ORG, 'p1')
    expect(rows.map((row) => row.id)).toEqual(['s1', 's2'])
  })

  it('create trims name and preserves group/color payload', async () => {
    const client = createKbTestClient({ tables: { states: [] } })
    const states = createStatesModule(client)

    const state = await states.mutations.create({
      organisation_id: ORG,
      project_id: 'p1',
      name: '  In Progress  ',
      group_key: 'started',
      color: '#123456',
    })
    expect(state).toMatchObject({ name: 'In Progress', group_key: 'started', color: '#123456', project_id: 'p1' })
  })
})