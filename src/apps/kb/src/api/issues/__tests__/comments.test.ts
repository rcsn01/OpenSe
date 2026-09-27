import { describe, expect, it } from 'vitest'
import { createKbTestClient } from '../../__tests__/kbTestClient'
import { createCommentsModule } from '../concepts/comments'

const ORG = 'org-1'
const PROJECT = 'proj-1'
const ISSUE = 'issue-1'
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('comments concept', () => {
  it('fetch returns live comments in ascending created_at order', async () => {
    const client = createKbTestClient({
      tables: {
        issue_comments: [
          { id: 'c2', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, description_text: 'second', created_at: '2026-01-02', deleted_at: null },
          { id: 'c1', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, description_text: 'first', created_at: '2026-01-01', deleted_at: null },
          { id: 'c3', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, description_text: 'deleted', created_at: '2026-01-03', deleted_at: '2026-01-04' },
        ],
      },
    })
    const comments = createCommentsModule(client)

    expect((await comments.fetch.forIssue(ORG, ISSUE)).map((row) => row.id)).toEqual(['c1', 'c2'])
  })

  it('create trims HTML/text, preserves JSON, and journals the original description text', async () => {
    const client = createKbTestClient({
      currentUser: 'viewer',
      tables: { issue_comments: [], issue_activities: [] },
    })
    const comments = createCommentsModule(client)

    const comment = await comments.mutations.create({
      organisation_id: ORG,
      project_id: PROJECT,
      issue_id: ISSUE,
      description_json: { type: 'doc', content: [] },
      description_html: '  <p>Hello</p>  ',
      description_text: '  Hello  ',
    })
    await flush()

    expect(comment).toMatchObject({ description_html: '<p>Hello</p>', description_text: 'Hello' })
    expect(comment.description_json).toEqual({ type: 'doc', content: [] })
    expect(client.tables.issue_activities[0]).toMatchObject({
      name: 'comment.added',
      title: 'Added comment',
      description_text: '  Hello  ',
    })
  })
})