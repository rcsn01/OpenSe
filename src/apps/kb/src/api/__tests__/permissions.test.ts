import { describe, expect, it } from 'vitest'
import { createKbTestClient } from './kbTestClient'
import { createPermissionsModule } from '../permissions'

const ORG = 'org-1'

describe('permissions concept', () => {
  it('fetch.myPermissions returns the organisation codes in code order', async () => {
    const client = createKbTestClient({
      tables: {
        my_permissions: [
          { organisation_id: ORG, code: 'issues.create' },
          { organisation_id: ORG, code: 'app.admin' },
          { organisation_id: ORG, code: 'projects.update' },
          { organisation_id: 'org-2', code: 'other.org' },
        ],
      },
    })
    const permissions = createPermissionsModule(client)

    const codes = await permissions.fetch.myPermissions(ORG)
    expect(codes).toEqual(['app.admin', 'issues.create', 'projects.update'])
  })
})