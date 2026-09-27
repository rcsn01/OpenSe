import { describe, expect, it } from 'vitest'
import { createKbTestClient } from '../../__tests__/kbTestClient'
import { createMentionsModule } from '../concepts/mentions'

const ORG = 'org-1'
const PROJECT = 'proj-1'
const ISSUE = 'issue-1'
const VIEWER = 'viewer'
const flush = () => new Promise((resolve) => setTimeout(resolve, 0))

describe('mentions concept', () => {
  it('fetch enriches mention rows with profiles', async () => {
    const client = createKbTestClient({
      tables: {
        issue_mentions: [
          { id: 'm1', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, profile_id: 'alice', created_at: '2026-01-01', deleted_at: null },
          { id: 'm2', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, profile_id: 'missing', created_at: '2026-01-02', deleted_at: null },
        ],
        profiles: [{ id: 'alice', email: 'alice@x.dev', full_name: 'Alice', username: 'alice', avatar_url: null }],
      },
    })
    const mentions = createMentionsModule(client)

    const rows = await mentions.fetch.forIssue(ORG, ISSUE)
    expect(rows[0].profile).toMatchObject({ id: 'alice', full_name: 'Alice' })
    expect(rows[1].profile).toBeNull()
  })

  it('add creates the mention and only notifies non-self, unmuted profiles', async () => {
    const client = createKbTestClient({
      currentUser: VIEWER,
      tables: {
        issue_mentions: [],
        issue_activities: [],
        notifications: [],
        user_notification_preferences: [
          { id: 'pref', organisation_id: ORG, profile_id: 'muted', status: 'muted', payload: null, deleted_at: null },
        ],
      },
    })
    const mentions = createMentionsModule(client)

    const normal = await mentions.mutations.add({
      organisationId: ORG,
      projectId: PROJECT,
      issueId: ISSUE,
      profileId: 'alice',
    })
    expect(normal.profile).toBeNull()
    expect(client.tables.notifications).toHaveLength(1)
    expect(client.tables.notifications[0]).toMatchObject({
      profile_id: 'alice',
      actor_profile_id: VIEWER,
      name: 'mention.added',
      title: 'You were mentioned on an issue',
    })

    await mentions.mutations.add({
      organisationId: ORG,
      projectId: PROJECT,
      issueId: ISSUE,
      profileId: VIEWER,
    })
    await mentions.mutations.add({
      organisationId: ORG,
      projectId: PROJECT,
      issueId: ISSUE,
      profileId: 'muted',
    })
    expect(client.tables.notifications).toHaveLength(1)

    await flush()
    expect(client.tables.issue_activities.map((row) => row.name)).toEqual([
      'mention.added',
      'mention.added',
      'mention.added',
    ])
  })

  it('remove soft-deletes with status and journals previous profile', async () => {
    const client = createKbTestClient({
      currentUser: VIEWER,
      tables: {
        issue_mentions: [
          { id: 'm1', organisation_id: ORG, project_id: PROJECT, issue_id: ISSUE, profile_id: 'alice', status: 'active', deleted_at: null },
        ],
        issue_activities: [],
      },
    })
    const mentions = createMentionsModule(client)

    await mentions.mutations.remove({ organisationId: ORG, issueId: ISSUE, mentionId: 'm1' })
    await flush()
    expect(client.tables.issue_mentions[0]).toMatchObject({ status: 'deleted', deleted_at: expect.any(String) })
    expect((client.tables.issue_activities[0].payload as Record<string, unknown>).previous).toEqual({
      profile_id: 'alice',
    })
  })
})