import { describe, expect, it } from 'vitest'
import { projectKeys } from '../projects/kbKeys'

// The key arrays are the cache identity: moving the factory out of the hook file must
// not reshape a single array. Every factory takes nullable ids, and callers rely on that.
describe('projectKeys', () => {
  it('keeps every key array identical, including nullable ids', () => {
    expect(projectKeys.all('org-1')).toEqual(['open-kb', 'projects', 'org-1'])
    expect(projectKeys.all(null)).toEqual(['open-kb', 'projects', null])

    expect(projectKeys.detail('org-1', 'proj-1')).toEqual([
      'open-kb',
      'projects',
      'org-1',
      'detail',
      'proj-1',
    ])
    expect(projectKeys.detail(null, null)).toEqual(['open-kb', 'projects', null, 'detail', null])

    expect(projectKeys.members('org-1', 'proj-1')).toEqual([
      'open-kb',
      'projects',
      'org-1',
      'members',
      'proj-1',
    ])
    expect(projectKeys.members(null, null)).toEqual(['open-kb', 'projects', null, 'members', null])

    expect(projectKeys.tabs('org-1', 'proj-1')).toEqual(['open-kb', 'projects', 'org-1', 'tabs', 'proj-1'])
    expect(projectKeys.tabs(null, null)).toEqual(['open-kb', 'projects', null, 'tabs', null])

    expect(projectKeys.summary('org-1')).toEqual(['open-kb', 'project-summary', 'org-1'])
    expect(projectKeys.summary(null)).toEqual(['open-kb', 'project-summary', null])

    // The sweep factory equals the raw literal useRemoveProjectMember used to inline.
    expect(projectKeys.membersRoot('org-1')).toEqual(['open-kb', 'projects', 'org-1', 'members'])
    expect(projectKeys.membersRoot(null)).toEqual(['open-kb', 'projects', null, 'members'])
  })
})