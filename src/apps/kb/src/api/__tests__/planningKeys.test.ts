import { describe, expect, it } from 'vitest'
import { planningKeys } from '../planning/kbKeys'

// The key arrays are the cache identity: moving the factory out of the hook file must
// not reshape a single array. Every factory takes nullable ids, and callers rely on that.
describe('planningKeys', () => {
  it('keeps every key array identical, including nullable ids', () => {
    expect(planningKeys.cycles('org-1', 'p1')).toEqual(['open-kb', 'cycles', 'org-1', 'p1'])
    expect(planningKeys.cycles('org-1')).toEqual(['open-kb', 'cycles', 'org-1', 'all'])
    expect(planningKeys.cycles(null, null)).toEqual(['open-kb', 'cycles', null, 'all'])

    expect(planningKeys.modules('org-1', 'p1')).toEqual(['open-kb', 'modules', 'org-1', 'p1'])
    expect(planningKeys.modules('org-1')).toEqual(['open-kb', 'modules', 'org-1', 'all'])

    expect(planningKeys.estimatePoints('org-1', 'p1')).toEqual(['open-kb', 'estimate-points', 'org-1', 'p1'])
    expect(planningKeys.estimatePoints('org-1')).toEqual(['open-kb', 'estimate-points', 'org-1', 'all'])

    expect(planningKeys.issueCycles('org-1', 'i1')).toEqual(['open-kb', 'issue-cycles', 'org-1', 'i1'])
    expect(planningKeys.issueCycles(null, null)).toEqual(['open-kb', 'issue-cycles', null, null])

    expect(planningKeys.cycleIssues('org-1', 'p1')).toEqual(['open-kb', 'cycle-issues', 'org-1', 'p1'])
    expect(planningKeys.cycleIssues('org-1')).toEqual(['open-kb', 'cycle-issues', 'org-1', 'all'])

    expect(planningKeys.issueModules('org-1', 'i1')).toEqual(['open-kb', 'issue-modules', 'org-1', 'i1'])
    expect(planningKeys.issueModules(null, null)).toEqual(['open-kb', 'issue-modules', null, null])

    expect(planningKeys.moduleIssues('org-1', 'p1')).toEqual(['open-kb', 'module-issues', 'org-1', 'p1'])
    expect(planningKeys.moduleIssues('org-1')).toEqual(['open-kb', 'module-issues', 'org-1', 'all'])
  })

  it('the sweep factories equal the raw literals the hooks used to inline', () => {
    expect(planningKeys.cyclesRoot('org-1')).toEqual(['open-kb', 'cycles', 'org-1'])
    expect(planningKeys.cyclesRoot(null)).toEqual(['open-kb', 'cycles', null])

    expect(planningKeys.modulesRoot('org-1')).toEqual(['open-kb', 'modules', 'org-1'])
    expect(planningKeys.modulesRoot(null)).toEqual(['open-kb', 'modules', null])

    expect(planningKeys.issueCyclesRoot('org-1')).toEqual(['open-kb', 'issue-cycles', 'org-1'])
    expect(planningKeys.issueCyclesRoot(null)).toEqual(['open-kb', 'issue-cycles', null])

    expect(planningKeys.issueModulesRoot('org-1')).toEqual(['open-kb', 'issue-modules', 'org-1'])
    expect(planningKeys.issueModulesRoot(null)).toEqual(['open-kb', 'issue-modules', null])
  })
})