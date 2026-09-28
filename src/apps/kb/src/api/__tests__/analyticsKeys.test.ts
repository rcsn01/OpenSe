import { describe, expect, it } from 'vitest'
import { analyticsKeys } from '../analytics/kbKeys'

// The key arrays are the cache identity: the factory must reproduce today's raw
// literal exactly, nullable ids included.
describe('analyticsKeys', () => {
  it('keeps the key array identical to the raw literal it replaces', () => {
    expect(analyticsKeys.summary('org-1')).toEqual(['open-kb', 'analytics-summary', 'org-1'])
    expect(analyticsKeys.summary(null)).toEqual(['open-kb', 'analytics-summary', null])
  })
})