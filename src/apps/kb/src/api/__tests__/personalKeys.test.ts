import { describe, expect, it } from 'vitest'
import { personalKeys } from '../personal/kbKeys'

// The key arrays are the cache identity: moving the factory out of the hook file must
// not reshape a single array. Every factory takes nullable ids, and callers rely on that.
describe('personalKeys', () => {
  it('keeps every key array identical, including nullable ids', () => {
    expect(personalKeys.favorites('org-1', 'u1')).toEqual(['open-kb', 'personal', 'org-1', 'u1', 'favorites'])
    expect(personalKeys.favorites(null, null)).toEqual(['open-kb', 'personal', null, null, 'favorites'])

    expect(personalKeys.recent('org-1', 'u1')).toEqual(['open-kb', 'personal', 'org-1', 'u1', 'recent'])
    expect(personalKeys.recent(null, null)).toEqual(['open-kb', 'personal', null, null, 'recent'])

    // The sweep factory equals the raw literal useRemoveFavorite used to inline.
    expect(personalKeys.all('org-1')).toEqual(['open-kb', 'personal', 'org-1'])
    expect(personalKeys.all(null)).toEqual(['open-kb', 'personal', null])
  })
})