import { describe, expect, it } from 'vitest'
import { teamKeys } from '../teams/kbKeys'

// The key arrays are the cache identity: moving the factory out of the hook file must
// not reshape a single array. Every factory takes nullable ids, and callers rely on that.
describe('teamKeys', () => {
  it('keeps every key array identical, including nullable ids', () => {
    expect(teamKeys.all('org-1')).toEqual(['open-kb', 'teams', 'org-1'])
    expect(teamKeys.all(null)).toEqual(['open-kb', 'teams', null])

    expect(teamKeys.members('org-1', 'team-1')).toEqual(['open-kb', 'teams', 'org-1', 'members', 'team-1'])
    expect(teamKeys.members('org-1')).toEqual(['open-kb', 'teams', 'org-1', 'members', 'all'])
    expect(teamKeys.members('org-1', null)).toEqual(['open-kb', 'teams', 'org-1', 'members', 'all'])
    expect(teamKeys.members(null, null)).toEqual(['open-kb', 'teams', null, 'members', 'all'])

    // The sweep factory equals the raw literal useRemoveTeamMember used to inline.
    expect(teamKeys.membersRoot('org-1')).toEqual(['open-kb', 'teams', 'org-1', 'members'])
    expect(teamKeys.membersRoot(null)).toEqual(['open-kb', 'teams', null, 'members'])
  })
})