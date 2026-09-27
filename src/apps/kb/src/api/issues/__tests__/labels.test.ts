import { describe, expect, it } from 'vitest'
import { createKbTestClient } from '../../__tests__/kbTestClient'
import { issueKeys } from '../kbKeys'
import { createLabelsModule } from '../concepts/labels'

const ORG = 'org-1'

describe('labels concept', () => {
  it('fetch includes project and org labels when project-scoped, and excludes deleted/other org rows', async () => {
    const client = createKbTestClient({
      tables: {
        labels: [
          { id: 'project-label', organisation_id: ORG, project_id: 'p1', name: 'Alpha', color: '#aaa', parent_id: null, deleted_at: null },
          { id: 'global-label', organisation_id: ORG, project_id: null, name: 'Beta', color: '#bbb', parent_id: null, deleted_at: null },
          { id: 'other-project', organisation_id: ORG, project_id: 'p2', name: 'Gamma', color: '#ccc', parent_id: null, deleted_at: null },
          { id: 'deleted', organisation_id: ORG, project_id: 'p1', name: 'Gone', color: '#ddd', parent_id: null, deleted_at: '2026-01-01' },
          { id: 'other-org', organisation_id: 'org-2', project_id: null, name: 'Elsewhere', color: '#eee', parent_id: null, deleted_at: null },
        ],
      },
    })
    const labels = createLabelsModule(client)

    const rows = await labels.fetch.all(ORG, 'p1')
    expect(rows.map((row) => row.id)).toEqual(['project-label', 'global-label'])
  })

  it('create trims the name, normalizes empty project to null, and declares labels invalidation', async () => {
    const client = createKbTestClient({ tables: { labels: [] } })
    const labels = createLabelsModule(client)

    const label = await labels.mutations.create({
      organisation_id: ORG,
      project_id: '',
      name: '  Bug  ',
      color: '#ff0000',
    })
    expect(label).toMatchObject({ organisation_id: ORG, project_id: null, name: 'Bug', color: '#ff0000' })
    expect(labels.invalidates.create({ organisation_id: ORG, project_id: null, name: 'x', color: '#000' })).toEqual([
      issueKeys.labels(ORG, null),
    ])
  })
})