import { describe, expect, it } from 'vitest'
import { createKbTestClient } from './kbTestClient'
import { createPlanningModule } from '../planning'

const ORG = 'org-1'

const projectRow = { id: 'p1', name: 'Alpha', identifier: 'ALPHA' }

describe('planning concept', () => {
  it('fetch.cycles scopes to org (and optional project), live rows, newest starts_at first', async () => {
    const client = createKbTestClient({
      tables: {
        projects: [projectRow, { id: 'p2', name: 'Beta', identifier: 'BETA' }],
        cycles: [
          { id: 'c1', organisation_id: ORG, project_id: 'p1', name: 'Late', starts_at: '2026-03-01', created_at: '2026-01-01', status: 'active', deleted_at: null },
          { id: 'c2', organisation_id: ORG, project_id: 'p1', name: 'Null starts', starts_at: null, created_at: '2026-01-02', status: 'active', deleted_at: null },
          { id: 'c3', organisation_id: ORG, project_id: 'p2', name: 'Other project', starts_at: '2026-04-01', created_at: '2026-01-03', status: 'active', deleted_at: null },
          { id: 'c4', organisation_id: ORG, project_id: 'p1', name: 'Deleted', starts_at: '2026-05-01', created_at: '2026-01-04', status: 'active', deleted_at: '2026-01-05' },
          { id: 'c5', organisation_id: 'org-2', project_id: 'p1', name: 'Other org', starts_at: '2026-06-01', created_at: '2026-01-06', status: 'active', deleted_at: null },
        ],
      },
    })
    const planning = createPlanningModule(client)

    const all = await planning.fetch.cycles({ organisationId: ORG })
    expect(all.map((row) => row.id)).toEqual(['c3', 'c1', 'c2'])
    expect(all[0].project).toEqual({ id: 'p2', name: 'Beta', identifier: 'BETA' })

    const ofProject = await planning.fetch.cycles({ organisationId: ORG, projectId: 'p1' })
    expect(ofProject.map((row) => row.id)).toEqual(['c1', 'c2'])
  })

  it('fetch.estimatePoints orders by sort/value and embeds the estimate chain', async () => {
    const client = createKbTestClient({
      tables: {
        projects: [projectRow],
        estimates: [
          { id: 'e1', organisation_id: ORG, project_id: 'p1', name: 'Fibonacci', description_text: null, created_at: '2026-01-01', deleted_at: null },
        ],
        estimate_points: [
          { id: 'ep2', organisation_id: ORG, project_id: 'p1', estimate_id: 'e1', name: '5', value: 5, sort_order: 1, created_at: '2026-01-01', deleted_at: null },
          { id: 'ep1', organisation_id: ORG, project_id: 'p1', estimate_id: 'e1', name: '3', value: 3, sort_order: 1, created_at: '2026-01-01', deleted_at: null },
          { id: 'ep3', organisation_id: ORG, project_id: 'p1', estimate_id: 'e1', name: '8', value: 8, sort_order: 2, created_at: '2026-01-01', deleted_at: null },
          { id: 'ep4', organisation_id: ORG, project_id: 'p1', estimate_id: 'e1', name: 'Deleted', value: 13, sort_order: 0, created_at: '2026-01-01', deleted_at: '2026-01-02' },
        ],
      },
    })
    const planning = createPlanningModule(client)

    const points = await planning.fetch.estimatePoints({ organisationId: ORG })
    expect(points.map((row) => row.id)).toEqual(['ep1', 'ep2', 'ep3'])
    expect(points[0].estimate).toMatchObject({ id: 'e1', name: 'Fibonacci' })
    expect(points[0].estimate?.project).toEqual(projectRow)
    expect(points[0].value).toBe(3)
  })

  it('issue/module link fetches scope to the issue and normalize the embed', async () => {
    const client = createKbTestClient({
      tables: {
        projects: [projectRow, { id: 'p2', name: 'Beta', identifier: 'BETA' }],
        cycles: [{ id: 'c1', organisation_id: ORG, project_id: 'p1', name: 'Sprint', status: 'active', created_at: '2026-01-01', deleted_at: null }],
        modules: [{ id: 'm1', organisation_id: ORG, project_id: 'p1', name: 'Core', status: 'planned', created_at: '2026-01-01', deleted_at: null }],
        cycle_issues: [
          { id: 'l1', organisation_id: ORG, project_id: 'p1', issue_id: 'i1', cycle_id: 'c1', created_at: '2026-01-02', deleted_at: null },
          { id: 'l2', organisation_id: ORG, project_id: 'p1', issue_id: 'i2', cycle_id: 'c1', created_at: '2026-01-03', deleted_at: null },
          { id: 'l3', organisation_id: ORG, project_id: 'p1', issue_id: 'i1', cycle_id: 'c1', created_at: '2026-01-04', deleted_at: '2026-01-05' },
        ],
        module_issues: [
          { id: 'k1', organisation_id: ORG, project_id: 'p1', issue_id: 'i1', module_id: 'm1', created_at: '2026-01-02', deleted_at: null },
        ],
      },
    })
    const planning = createPlanningModule(client)

    const cycleLinks = await planning.fetch.issueCycleLinks(ORG, 'i1')
    expect(cycleLinks.map((row) => row.id)).toEqual(['l1'])
    expect(cycleLinks[0].cycle).toMatchObject({ id: 'c1', name: 'Sprint' })
    expect(cycleLinks[0].cycle?.project).toEqual(projectRow)

    const moduleLinks = await planning.fetch.issueModuleLinks(ORG, 'i1')
    expect(moduleLinks.map((row) => row.id)).toEqual(['k1'])
    expect(moduleLinks[0].module).toMatchObject({ id: 'm1', name: 'Core' })

    const projectCycleLinks = await planning.fetch.cycleIssueLinks({ organisationId: ORG, projectId: 'p1' })
    expect(projectCycleLinks.map((row) => row.id)).toEqual(['l1', 'l2'])
  })

  it('createCycle and createModule trim their payloads and embed the project', async () => {
    const client = createKbTestClient({
      tables: { projects: [projectRow], cycles: [], modules: [] },
    })
    const planning = createPlanningModule(client)

    const cycle = await planning.mutations.createCycle({
      organisation_id: ORG,
      project_id: 'p1',
      name: '  Sprint 1  ',
      description_text: '  First sprint  ',
      starts_at: '2026-02-01',
      ends_at: '',
      status: 'active',
    })
    expect(cycle.name).toBe('Sprint 1')
    expect(cycle.description_text).toBe('First sprint')
    expect(cycle.starts_at).toBe('2026-02-01')
    expect(cycle.ends_at).toBeNull()
    expect(cycle.project).toEqual(projectRow)

    const projectModule = await planning.mutations.createModule({
      organisation_id: ORG,
      project_id: 'p1',
      name: '  Core  ',
      status: 'planned',
    })
    expect(projectModule.name).toBe('Core')
  })

  it('link adds insert and return the normalized embed', async () => {
    const client = createKbTestClient({
      tables: {
        projects: [projectRow, { id: 'p2', name: 'Beta', identifier: 'BETA' }],
        cycles: [{ id: 'c1', organisation_id: ORG, project_id: 'p1', name: 'Sprint', status: 'active', created_at: '2026-01-01', deleted_at: null }],
        modules: [{ id: 'm1', organisation_id: ORG, project_id: 'p1', name: 'Core', status: 'planned', created_at: '2026-01-01', deleted_at: null }],
        cycle_issues: [],
        module_issues: [],
      },
    })
    const planning = createPlanningModule(client)

    const cycleLink = await planning.mutations.addIssueCycleLink({
      organisationId: ORG,
      projectId: 'p1',
      issueId: 'i1',
      cycleId: 'c1',
    })
    expect(cycleLink.cycle).toMatchObject({ id: 'c1', name: 'Sprint' })
    expect(client.tables.cycle_issues).toHaveLength(1)

    const moduleLink = await planning.mutations.addIssueModuleLink({
      organisationId: ORG,
      projectId: 'p1',
      issueId: 'i1',
      moduleId: 'm1',
    })
    expect(moduleLink.module).toMatchObject({ id: 'm1', name: 'Core' })
    expect(client.tables.module_issues).toHaveLength(1)
  })

  it('link removes soft-delete via the map — deleted_at only, matched row only', async () => {
    const client = createKbTestClient({
      tables: {
        cycle_issues: [
          { id: 'l1', organisation_id: ORG, project_id: 'p1', issue_id: 'i1', cycle_id: 'c1', deleted_at: null },
          { id: 'l2', organisation_id: 'org-2', project_id: 'p1', issue_id: 'i1', cycle_id: 'c1', deleted_at: null },
        ],
        module_issues: [{ id: 'k1', organisation_id: ORG, project_id: 'p1', issue_id: 'i1', module_id: 'm1', deleted_at: null }],
      },
    })
    const planning = createPlanningModule(client)

    await planning.mutations.removeIssueCycleLink({ organisationId: ORG, linkId: 'l1' })
    const removedCycle = client.tables.cycle_issues.find((row) => row.id === 'l1')
    expect(removedCycle?.deleted_at).toEqual(expect.any(String))
    expect('status' in (removedCycle ?? {})).toBe(false)
    expect(client.tables.cycle_issues.find((row) => row.id === 'l2')?.deleted_at).toBeNull()

    await planning.mutations.removeIssueModuleLink({ organisationId: ORG, linkId: 'k1' })
    expect(client.tables.module_issues.find((row) => row.id === 'k1')?.deleted_at).toEqual(expect.any(String))
  })

  it('invalidates return exactly the arrays the hooks invalidated before the migration', () => {
    const client = createKbTestClient()
    const planning = createPlanningModule(client)

    expect(planning.invalidates.createCycle({ organisation_id: ORG, project_id: 'p1', name: 'Sprint', status: 'active' })).toEqual([
      ['open-kb', 'cycles', ORG],
      ['open-kb', 'project-summary', ORG],
    ])

    expect(planning.invalidates.createModule({ organisation_id: ORG, project_id: 'p1', name: 'Core', status: 'planned' })).toEqual([
      ['open-kb', 'modules', ORG],
      ['open-kb', 'project-summary', ORG],
    ])

    expect(
      planning.invalidates.addIssueCycleLink({ organisationId: ORG, projectId: 'p1', issueId: 'i1', cycleId: 'c1' }),
    ).toEqual([['open-kb', 'issue-cycles', ORG, 'i1']])

    expect(planning.invalidates.removeIssueCycleLink({ organisationId: ORG, linkId: 'l1' })).toEqual([
      ['open-kb', 'issue-cycles', ORG],
    ])

    expect(
      planning.invalidates.addIssueModuleLink({ organisationId: ORG, projectId: 'p1', issueId: 'i1', moduleId: 'm1' }),
    ).toEqual([['open-kb', 'issue-modules', ORG, 'i1']])

    expect(planning.invalidates.removeIssueModuleLink({ organisationId: ORG, linkId: 'k1' })).toEqual([
      ['open-kb', 'issue-modules', ORG],
    ])
  })
})