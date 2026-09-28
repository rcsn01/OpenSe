import { describe, expect, it } from 'vitest'
import { deployBoardKeys } from '../deployBoards/kbKeys'

// The key arrays are the cache identity: moving the factory out of the hook file must
// not reshape a single array. Every factory takes nullable ids, and callers rely on that.
describe('deployBoardKeys', () => {
  it('keeps every key array identical, including nullable ids', () => {
    expect(deployBoardKeys.project('org-1', 'proj-1')).toEqual(['open-kb', 'deploy-boards', 'org-1', 'proj-1'])
    expect(deployBoardKeys.project(null, null)).toEqual(['open-kb', 'deploy-boards', null, null])

    expect(deployBoardKeys.publicBoard('alpha')).toEqual(['open-kb', 'public-deploy-board', 'alpha'])
    expect(deployBoardKeys.publicBoard(null)).toEqual(['open-kb', 'public-deploy-board', null])

    expect(deployBoardKeys.publicIssues('alpha')).toEqual(['open-kb', 'public-deploy-board-issues', 'alpha'])
    expect(deployBoardKeys.publicIssues(null)).toEqual(['open-kb', 'public-deploy-board-issues', null])
  })
})