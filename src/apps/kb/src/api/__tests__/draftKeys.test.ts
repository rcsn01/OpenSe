import { describe, expect, it } from 'vitest'
import { draftKeys } from '../drafts/kbKeys'

// The key arrays are the cache identity: moving the factory out of the hook file must
// not reshape a single array. Every factory takes nullable ids, and callers rely on that.
describe('draftKeys', () => {
  it('keeps every key array identical, including nullable ids', () => {
    expect(draftKeys.list('org-1', 'u1')).toEqual(['open-kb', 'draft-issues', 'org-1', 'u1'])
    expect(draftKeys.list(null, null)).toEqual(['open-kb', 'draft-issues', null, null])

    expect(draftKeys.detail('org-1', 'draft-1')).toEqual(['open-kb', 'draft-issues', 'org-1', 'detail', 'draft-1'])
    expect(draftKeys.detail(null, null)).toEqual(['open-kb', 'draft-issues', null, 'detail', null])

    // The sweep factory equals the raw literals the draft hooks used to inline.
    expect(draftKeys.all('org-1')).toEqual(['open-kb', 'draft-issues', 'org-1'])
    expect(draftKeys.all(null)).toEqual(['open-kb', 'draft-issues', null])
  })
})