import { describe, expect, it } from 'vitest'
import { permissionsKeys } from '../permissions/kbKeys'

// The key arrays are the cache identity: the factory must reproduce today's raw
// literal exactly, nullable ids included.
describe('permissionsKeys', () => {
  it('keeps the key array identical to the raw literal it replaces', () => {
    expect(permissionsKeys.all('org-1')).toEqual(['open-kb', 'permissions', 'org-1'])
    expect(permissionsKeys.all(null)).toEqual(['open-kb', 'permissions', null])
  })
})