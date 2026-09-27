import { describe, expect, it } from 'vitest'
import { createKbTestClient } from '../../__tests__/kbTestClient'
import { createSubscribersModule } from '../concepts/subscribers'

const ORG = 'org-1'
const PROJECT = 'proj-1'
const ISSUE = 'issue-1'
const VIEWER = 'viewer-1'

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('subscribers concept', () => {
  it('fetch enriches subscriber rows with profiles', async () => {
    const client = createKbTestClient({
      currentUser: VIEWER,
      tables: {
        issue_subscribers: [
          { id: 's1', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, profile_id: 'alice', created_at: '2026-01-01T00:00:00Z', deleted_at: null },
          { id: 's2', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, profile_id: null, created_at: '2026-01-02T00:00:00Z', deleted_at: null },
          { id: 's3', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, profile_id: 'ghost', created_at: '2026-01-03T00:00:00Z', deleted_at: null },
        ],
        profiles: [
          { id: 'alice', email: 'alice@x.dev', full_name: 'Alice', username: 'alice', avatar_url: null },
        ],
      },
    })
    const subscribers = createSubscribersModule(client)

    const rows = await subscribers.fetch.forIssue(ORG, ISSUE)
    expect(rows).toHaveLength(3)
    expect(rows[0]).toMatchObject({ id: 's1', profile_id: 'alice' })
    expect(rows[0].profile).toMatchObject({ id: 'alice', full_name: 'Alice' })
    expect(rows[1].profile).toBeNull()
    expect(rows[2].profile).toBeNull()
  })

  it('subscribe inserts an active subscriber with a null profile and journals subscriber.added', async () => {
    const client = createKbTestClient({
      currentUser: VIEWER,
      tables: { issue_subscribers: [], issue_activities: [] },
    })
    const subscribers = createSubscribersModule(client)

    const subscriber = await subscribers.mutations.subscribe({
      organisationId: ORG,
      projectId: PROJECT,
      issueId: ISSUE,
      profileId: 'alice',
    })
    await flush()

    expect(subscriber).toMatchObject({ issue_id: ISSUE, profile_id: 'alice', profile: null })
    expect(client.tables.issue_subscribers[0]).toMatchObject({ status: 'active' })
    expect(client.tables.issue_activities[0]).toMatchObject({
      name: 'subscriber.added',
      title: 'Started watching issue',
    })
    expect(client.tables.issue_activities[0].payload).toMatchObject({ entity: 'issue_subscriber' })
  })

  it('unsubscribe soft-deletes with status and journals subscriber.removed', async () => {
    const client = createKbTestClient({
      currentUser: VIEWER,
      tables: {
        issue_subscribers: [
          { id: 's1', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, profile_id: 'alice', status: 'active', created_at: '2026-01-01T00:00:00Z', deleted_at: null },
        ],
        issue_activities: [],
      },
    })
    const subscribers = createSubscribersModule(client)

    await subscribers.mutations.unsubscribe({ organisationId: ORG, issueId: ISSUE, subscriberId: 's1' })
    await flush()

    expect(client.tables.issue_subscribers[0]).toMatchObject({ deleted_at: expect.any(String), status: 'deleted' })
    expect(client.tables.issue_activities[0]).toMatchObject({
      name: 'subscriber.removed',
      title: 'Stopped watching issue',
    })
    expect((client.tables.issue_activities[0].payload as Record<string, unknown>).previous).toEqual({
      profile_id: 'alice',
    })
  })
})