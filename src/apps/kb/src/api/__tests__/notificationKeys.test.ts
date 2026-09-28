import { describe, expect, it } from 'vitest'
import { notificationKeys } from '../notifications/kbKeys'

// The key arrays are the cache identity: moving the factory out of the hook file must
// not reshape a single array. Every factory takes nullable ids, and callers rely on that.
describe('notificationKeys', () => {
  it('keeps every key array identical, including nullable ids', () => {
    expect(notificationKeys.list('org-1', 'u1')).toEqual(['open-kb', 'notifications', 'org-1', 'u1'])
    expect(notificationKeys.list(null, null)).toEqual(['open-kb', 'notifications', null, null])

    expect(notificationKeys.preference('org-1', 'u1')).toEqual([
      'open-kb',
      'notifications',
      'org-1',
      'u1',
      'preference',
    ])
    expect(notificationKeys.preference(null, null)).toEqual(['open-kb', 'notifications', null, null, 'preference'])

    // The sweep factory equals the raw literal useMarkNotificationRead used to inline.
    expect(notificationKeys.all('org-1')).toEqual(['open-kb', 'notifications', 'org-1'])
    expect(notificationKeys.all(null)).toEqual(['open-kb', 'notifications', null])
  })
})