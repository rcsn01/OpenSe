import { describe, expect, it } from 'vitest'
import { createKbTestClient } from '../../__tests__/kbTestClient'
import { createReactionsModule } from '../concepts/reactions'

const ORG = 'org-1'
const PROJECT = 'proj-1'
const ISSUE = 'issue-1'
const VIEWER = 'viewer-1'

const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

const seededClient = () =>
  createKbTestClient({
    currentUser: VIEWER,
    tables: {
      issue_reactions: [
        { id: 'r1', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, profile_id: 'u1', name: 'eyes', status: 'active', created_at: '2026-01-01T00:00:00Z', deleted_at: null },
        { id: 'r2', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, profile_id: 'u2', name: 'tada', status: 'active', created_at: '2026-01-02T00:00:00Z', deleted_at: null },
        { id: 'r3', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, profile_id: 'u3', name: 'gone', status: 'active', created_at: '2026-01-03T00:00:00Z', deleted_at: '2026-01-04T00:00:00Z' },
        { id: 'r4', organisation_id: 'org-2', project_id: PROJECT, issue_id: ISSUE, profile_id: 'u9', name: 'other', status: 'active', created_at: '2026-01-01T00:00:00Z', deleted_at: null },
      ],
      comment_reactions: [
        { id: 'cr1', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, comment_id: 'c1', profile_id: 'u1', name: 'rocket', status: 'active', created_at: '2026-01-01T00:00:00Z', deleted_at: null },
      ],
      issue_subscribers: [
        { id: 's0', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, profile_id: VIEWER, created_at: '2026-01-01T00:00:00Z', deleted_at: null },
        { id: 's1', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, profile_id: 'alice', created_at: '2026-01-01T00:00:00Z', deleted_at: null },
        { id: 's2', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, profile_id: 'bob-muted', created_at: '2026-01-01T00:00:00Z', deleted_at: null },
      ],
      user_notification_preferences: [
        { id: 'p1', organisation_id: ORG, profile_id: 'bob-muted', status: 'muted', payload: null, deleted_at: null },
      ],
      notifications: [],
      issue_activities: [],
    },
  })

describe('reactions concept', () => {
  it('fetches live reactions for the issue, org-scoped and ordered by created_at', async () => {
    const client = seededClient()
    const reactions = createReactionsModule(client)

    const issueReactions = await reactions.fetch.forIssue(ORG, ISSUE)
    expect(issueReactions.map((reaction) => reaction.id)).toEqual(['r1', 'r2'])

    const commentReactions = await reactions.fetch.forComments(ORG, ISSUE)
    expect(commentReactions.map((reaction) => reaction.id)).toEqual(['cr1'])
  })

  it('add inserts an active reaction and journals an activity that fans out to subscribers minus the actor and muted profiles', async () => {
    const client = seededClient()
    const reactions = createReactionsModule(client)

    const reaction = await reactions.mutations.add({
      organisationId: ORG,
      projectId: PROJECT,
      issueId: ISSUE,
      profileId: VIEWER,
      name: 'eyes',
    })

    expect(reaction).toMatchObject({ issue_id: ISSUE, profile_id: VIEWER, name: 'eyes' })
    expect(client.tables.issue_reactions.at(-1)).toMatchObject({ status: 'active' })

    await flush()

    const [activity] = client.tables.issue_activities
    expect(activity).toMatchObject({
      organisation_id: ORG,
      project_id: PROJECT,
      issue_id: ISSUE,
      name: 'reaction.added',
      title: 'Reacted eyes',
      status: 'active',
    })
    expect((activity.payload as Record<string, unknown>).current).toEqual({ profile_id: VIEWER, name: 'eyes' })

    // actor (viewer) excluded, muted (bob-muted) excluded → only alice notified
    expect(client.tables.notifications.map((row) => row.profile_id)).toEqual(['alice'])
    expect(client.tables.notifications[0]).toMatchObject({
      name: 'reaction.added',
      title: 'Reacted eyes',
      status: 'unread',
      actor_profile_id: VIEWER,
    })
  })

  it('remove soft-deletes with status and journals previous payload', async () => {
    const client = seededClient()
    const reactions = createReactionsModule(client)

    await reactions.mutations.remove({ organisationId: ORG, issueId: ISSUE, reactionId: 'r1' })
    await flush()

    const removed = client.tables.issue_reactions.find((row) => row.id === 'r1')
    expect(removed?.deleted_at).toBeTruthy()
    expect(removed?.status).toBe('deleted')

    const [activity] = client.tables.issue_activities
    expect(activity).toMatchObject({ name: 'reaction.removed', title: 'Removed reaction eyes' })
    expect((activity.payload as Record<string, unknown>).previous).toEqual({ profile_id: 'u1', name: 'eyes' })
  })

  it('remove of a missing reaction is idempotent and journals nothing', async () => {
    const client = seededClient()
    const reactions = createReactionsModule(client)

    await reactions.mutations.remove({ organisationId: ORG, issueId: ISSUE, reactionId: 'missing' })
    await flush()

    expect(client.tables.issue_activities).toHaveLength(0)
  })

  it('addComment/removeComment journal with comment-specific event names', async () => {
    const client = seededClient()
    const reactions = createReactionsModule(client)

    await reactions.mutations.addComment({
      organisationId: ORG,
      projectId: PROJECT,
      issueId: ISSUE,
      commentId: 'c1',
      profileId: VIEWER,
      name: 'rocket',
    })
    await flush()
    expect(client.tables.issue_activities[0]).toMatchObject({
      name: 'comment.reaction_added',
      title: 'Reacted rocket to comment',
    })

    await reactions.mutations.removeComment({ organisationId: ORG, issueId: ISSUE, reactionId: 'cr1' })
    await flush()
    expect(client.tables.issue_activities[1]).toMatchObject({
      name: 'comment.reaction_removed',
      title: 'Removed comment reaction rocket',
    })
    expect(client.tables.comment_reactions.find((row) => row.id === 'cr1')).toMatchObject({
      deleted_at: expect.any(String),
      status: 'deleted',
    })
  })
})