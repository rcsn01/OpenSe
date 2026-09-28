import { describe, expect, it } from 'vitest'
import { workflowKeys } from '../workflows/kbKeys'

// The key arrays are the cache identity: moving the factory out of the hook file must
// not reshape a single array. Every factory takes nullable ids, and callers rely on that.
describe('workflowKeys', () => {
  it('keeps the key array identical, including nullable ids', () => {
    expect(workflowKeys.project('org-1', 'p1')).toEqual(['open-kb', 'workflows', 'org-1', 'p1'])
    expect(workflowKeys.project(null, null)).toEqual(['open-kb', 'workflows', null, null])
  })
})