import { describe, expect, it } from 'vitest'
import { createKbTestClient } from '../../__tests__/kbTestClient'
import { createVotesModule } from '../concepts/votes'

const ORG = 'org-1'
const PROJECT = 'proj-1'
const ISSUE = 'issue-1'
const VIEWER = 'viewer-1'

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('votes concept', () => {
  it('fetches live votes for the issue, org-scoped', async () => {
    const client = createKbTestClient({
      currentUser: VIEWER,
      tables: {
        issue_votes: [
          { id: 'v1', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, profile_id: 'u1', created_at: '2026-01-01T00:00:00Z', deleted_at: null },
          { id: 'v2', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, profile_id: 'u2', created_at: '2026-01-02T00:00:00Z', deleted_at: '2026-01-03T00:00:00Z' },
          { id: 'v3', organisation_id: 'org-2', project_id: PROJECT, issue_id: ISSUE, profile_id: 'u3', created_at: '2026-01-01T00:00:00Z', deleted_at: null },
        ],
      },
    })
    const votes = createVotesModule(client)

    const rows = await votes.fetch.forIssue(ORG, ISSUE)
    expect(rows.map((row) => row.id)).toEqual(['v1'])
  })

  it('vote inserts an active vote and journals vote.added', async () => {
    const client = createKbTestClient({
      currentUser: VIEWER,
      tables: { issue_votes: [], issue_activities: [] },
    })
    const votes = createVotesModule(client)

    const vote = await votes.mutations.vote({
      organisationId: ORG,
      projectId: PROJECT,
      issueId: ISSUE,
      profileId: 'u1',
    })
    await flush()

    expect(vote).toMatchObject({ issue_id: ISSUE, profile_id: 'u1' })
    expect(client.tables.issue_votes[0]).toMatchObject({ status: 'active' })
    expect(client.tables.issue_activities[0]).toMatchObject({
      name: 'vote.added',
      title: 'Voted for issue',
    })
    expect(client.tables.issue_activities[0].payload).toMatchObject({ entity: 'issue_vote' })
    expect((client.tables.issue_activities[0].payload as Record<string, unknown>).current).toEqual({
      profile_id: 'u1',
    })
  })

  it('remove soft-deletes and journals vote.removed; the live-only unique index lets the profile vote again', async () => {
    const client = createKbTestClient({
      currentUser: VIEWER,
      uniqueIndexes: { issue_votes: [['issue_id', 'profile_id']] },
      tables: {
        issue_votes: [
          { id: 'v1', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, profile_id: 'u1', created_at: '2026-01-01T00:00:00Z', deleted_at: null },
        ],
        issue_activities: [],
      },
    })
    const votes = createVotesModule(client)

    await votes.mutations.remove({ organisationId: ORG, issueId: ISSUE, voteId: 'v1' })
    await flush()

    expect(client.tables.issue_votes[0]).toMatchObject({ deleted_at: expect.any(String), status: 'deleted' })
    expect(client.tables.issue_activities[0]).toMatchObject({ name: 'vote.removed', title: 'Removed vote' })

    // Soft-deleted row no longer conflicts with the partial unique index → re-vote succeeds.
    const second = await votes.mutations.vote({
      organisationId: ORG,
      projectId: PROJECT,
      issueId: ISSUE,
      profileId: 'u1',
    })
    expect(second.id).not.toBe('v1')
    expect(client.tables.issue_votes).toHaveLength(2)
  })
})