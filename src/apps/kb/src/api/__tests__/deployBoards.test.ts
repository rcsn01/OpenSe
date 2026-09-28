import { describe, expect, it } from 'vitest'
import { createKbTestClient } from './kbTestClient'
import { createDeployBoardsModule } from '../deployBoards'

const ORG = 'org-1'

describe('deployBoards concept', () => {
  it('fetch.project scopes to org+project, live rows, newest first', async () => {
    const client = createKbTestClient({
      tables: {
        project_deploy_boards: [
          { id: 'b2', organisation_id: ORG, project_id: 'p1', name: 'Second', slug: 'second', status: 'active', created_at: '2026-01-02', deleted_at: null },
          { id: 'b1', organisation_id: ORG, project_id: 'p1', name: 'First', slug: 'first', status: 'active', created_at: '2026-01-01', deleted_at: null },
          { id: 'b3', organisation_id: ORG, project_id: 'p1', name: 'Deleted', slug: 'deleted', status: 'active', created_at: '2026-01-03', deleted_at: '2026-01-04' },
          { id: 'b4', organisation_id: ORG, project_id: 'p2', name: 'Other project', slug: 'other-project', status: 'active', created_at: '2026-01-05', deleted_at: null },
          { id: 'b5', organisation_id: 'org-2', project_id: 'p1', name: 'Other org', slug: 'other-org', status: 'active', created_at: '2026-01-06', deleted_at: null },
        ],
      },
    })
    const boards = createDeployBoardsModule(client)

    const rows = await boards.fetch.project(ORG, 'p1')
    expect(rows.map((row) => row.id)).toEqual(['b2', 'b1'])
  })

  it('public fetches invoke the edge function with the trimmed slug', async () => {
    const client = createKbTestClient({
      functions: {
        'open-kb-public-deploy-board': (args) => {
          const body = (args?.body ?? {}) as { slug?: unknown }
          return {
            data: {
              board: body.slug
                ? { board_id: 'b1', slug: body.slug as string, title: 'Public board', project_name: 'Alpha' }
                : null,
              issues: body.slug ? [{ issue_id: 'i1', title: 'Shipped issue' }] : [],
            },
            error: null,
          }
        },
      },
    })
    const boards = createDeployBoardsModule(client)

    const board = await boards.fetch.publicBoard('  alpha  ')
    expect(board?.slug).toBe('alpha')
    expect(board?.board_id).toBe('b1')

    const issues = await boards.fetch.publicIssues('alpha')
    expect(issues).toHaveLength(1)
    expect(issues[0].issue_id).toBe('i1')

    // An empty slug short-circuits without invoking — this client declares no
    // handler, so a (wrong) invocation would throw loudly.
    const empty = await createDeployBoardsModule(createKbTestClient()).fetch.publicBoard('   ')
    expect(empty).toBeNull()
  })

  it('create builds the slug and defaults the name from the title', async () => {
    const client = createKbTestClient({ tables: { project_deploy_boards: [] } })
    const boards = createDeployBoardsModule(client)

    const board = await boards.mutations.create({
      organisation_id: ORG,
      project_id: 'p1',
      slug: 'Release Board!!',
      title: '  Releases  ',
      description_text: '  Public board  ',
    })
    expect(board.slug).toBe('release-board')
    expect(board.name).toBe('Releases')
    expect(board.title).toBe('Releases')
    expect(board.status).toBe('active')
    expect(client.tables.project_deploy_boards[0]).toMatchObject({
      organisation_id: ORG,
      project_id: 'p1',
      issue_id: null,
      name: 'Releases',
      slug: 'release-board',
      description_text: 'Public board',
      payload: {},
    })
  })

  it('update rebuilds the slug and trims the copy fields', async () => {
    const client = createKbTestClient({
      tables: {
        project_deploy_boards: [
          { id: 'b1', organisation_id: ORG, project_id: 'p1', name: 'Old', slug: 'old', title: 'Old', status: 'active', deleted_at: null },
        ],
      },
    })
    const boards = createDeployBoardsModule(client)

    const board = await boards.mutations.update({
      id: 'b1',
      organisation_id: ORG,
      project_id: 'p1',
      slug: 'New Slug',
      title: ' New Title ',
      description_text: ' New copy ',
    })
    expect(board.slug).toBe('new-slug')
    expect(board.name).toBe('New Title')
    expect(board.description_text).toBe('New copy')
  })

  it('delete soft-deletes the org+project+id matched row only', async () => {
    const client = createKbTestClient({
      tables: {
        project_deploy_boards: [
          { id: 'b1', organisation_id: ORG, project_id: 'p1', name: 'Target', slug: 'target', status: 'active', deleted_at: null },
          { id: 'b2', organisation_id: ORG, project_id: 'p2', name: 'Other project', slug: 'other', status: 'active', deleted_at: null },
          { id: 'b3', organisation_id: 'org-2', project_id: 'p1', name: 'Other org', slug: 'other-org', status: 'active', deleted_at: null },
        ],
      },
    })
    const boards = createDeployBoardsModule(client)

    await boards.mutations.delete({ organisationId: ORG, projectId: 'p1', boardId: 'b1' })

    expect(client.tables.project_deploy_boards.find((row) => row.id === 'b1')?.deleted_at).not.toBeNull()
    expect(client.tables.project_deploy_boards.find((row) => row.id === 'b2')?.deleted_at).toBeNull()
    expect(client.tables.project_deploy_boards.find((row) => row.id === 'b3')?.deleted_at).toBeNull()
  })

  it('invalidates return exactly the arrays the hooks invalidated before the migration', () => {
    const client = createKbTestClient()
    const boards = createDeployBoardsModule(client)

    expect(boards.invalidates.create({ organisation_id: ORG, project_id: 'p1', slug: 'x', title: 'X' })).toEqual([
      ['open-kb', 'deploy-boards', ORG, 'p1'],
    ])

    expect(boards.invalidates.update({ id: 'b1', organisation_id: ORG, project_id: 'p1' })).toEqual([
      ['open-kb', 'deploy-boards', ORG, 'p1'],
    ])

    expect(boards.invalidates.delete({ organisationId: ORG, projectId: 'p1', boardId: 'b1' })).toEqual([
      ['open-kb', 'deploy-boards', ORG, 'p1'],
    ])
  })
})