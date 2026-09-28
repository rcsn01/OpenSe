import { describe, expect, it } from 'vitest'
import { createKbTestClient } from './kbTestClient'
import { createNotificationsModule } from '../notifications'
import type { KbRow } from '../client'

const ORG = 'org-1'

describe('notifications concept', () => {
  it('fetch.list scopes to org+profile, live rows, newest first, capped at 100', async () => {
    const rows: KbRow[] = Array.from({ length: 105 }, (_, index) => ({
      id: `n${index}`,
      organisation_id: ORG,
      profile_id: 'u1',
      name: 'issue.assigned',
      title: `Notification ${index}`,
      status: 'unread',
      created_at: `2026-01-${String((index % 28) + 1).padStart(2, '0')}T10:00:00Z`,
      deleted_at: null,
    }))
    rows.push(
      { id: 'deleted', organisation_id: ORG, profile_id: 'u1', name: 'issue.assigned', title: 'Deleted', status: 'unread', created_at: '2026-01-31T10:00:00Z', deleted_at: '2026-02-01T10:00:00Z' },
      { id: 'other-profile', organisation_id: ORG, profile_id: 'u2', name: 'issue.assigned', title: 'Other profile', status: 'unread', created_at: '2026-01-30T10:00:00Z', deleted_at: null },
      { id: 'other-org', organisation_id: 'org-2', profile_id: 'u1', name: 'issue.assigned', title: 'Other org', status: 'unread', created_at: '2026-01-29T10:00:00Z', deleted_at: null },
    )
    const client = createKbTestClient({ tables: { notifications: rows } })
    const notifications = createNotificationsModule(client)

    const list = await notifications.fetch.list({ organisationId: ORG, profileId: 'u1' })
    expect(list).toHaveLength(100)
    expect(list.map((row) => row.id)).not.toContain('deleted')
    expect(list.map((row) => row.id)).not.toContain('other-profile')
  })

  it('fetch.preference returns the live preference row or null', async () => {
    const client = createKbTestClient({
      tables: {
        user_notification_preferences: [
          { id: 'pref1', organisation_id: ORG, profile_id: 'u1', name: 'Default notification preferences', status: 'active', payload: { issue_notifications_enabled: true }, deleted_at: null },
          { id: 'pref2', organisation_id: ORG, profile_id: 'u1', name: 'Deleted', status: 'active', payload: null, deleted_at: '2026-01-01' },
          { id: 'pref3', organisation_id: 'org-2', profile_id: 'u1', name: 'Other org', status: 'active', payload: null, deleted_at: null },
        ],
      },
    })
    const notifications = createNotificationsModule(client)

    const preference = await notifications.fetch.preference({ organisationId: ORG, profileId: 'u1' })
    expect(preference?.id).toBe('pref1')

    const missing = await notifications.fetch.preference({ organisationId: ORG, profileId: 'u404' })
    expect(missing).toBeNull()
  })

  it('markRead updates only the matched notification', async () => {
    const client = createKbTestClient({
      tables: {
        notifications: [
          { id: 'n1', organisation_id: ORG, profile_id: 'u1', status: 'unread', deleted_at: null },
          { id: 'n2', organisation_id: ORG, profile_id: 'u1', status: 'unread', deleted_at: null },
        ],
      },
    })
    const notifications = createNotificationsModule(client)

    await notifications.mutations.markRead({ organisationId: ORG, notificationId: 'n1' })

    expect(client.tables.notifications.find((row) => row.id === 'n1')?.status).toBe('read')
    expect(client.tables.notifications.find((row) => row.id === 'n2')?.status).toBe('unread')
  })

  it('markAllRead touches only the profile unread live rows', async () => {
    const client = createKbTestClient({
      tables: {
        notifications: [
          { id: 'n1', organisation_id: ORG, profile_id: 'u1', status: 'unread', deleted_at: null },
          { id: 'n2', organisation_id: ORG, profile_id: 'u1', status: 'unread', deleted_at: '2026-01-01' },
          { id: 'n3', organisation_id: ORG, profile_id: 'u1', status: 'archived', deleted_at: null },
          { id: 'n4', organisation_id: ORG, profile_id: 'u2', status: 'unread', deleted_at: null },
          { id: 'n5', organisation_id: 'org-2', profile_id: 'u1', status: 'unread', deleted_at: null },
        ],
      },
    })
    const notifications = createNotificationsModule(client)

    await notifications.mutations.markAllRead({ organisationId: ORG, profileId: 'u1' })

    expect(client.tables.notifications.find((row) => row.id === 'n1')?.status).toBe('read')
    expect(client.tables.notifications.find((row) => row.id === 'n2')?.status).toBe('unread')
    expect(client.tables.notifications.find((row) => row.id === 'n3')?.status).toBe('archived')
    expect(client.tables.notifications.find((row) => row.id === 'n4')?.status).toBe('unread')
    expect(client.tables.notifications.find((row) => row.id === 'n5')?.status).toBe('unread')
  })

  it('setIssueNotificationsEnabled merges the existing payload or inserts a preference', async () => {
    const client = createKbTestClient({
      tables: {
        user_notification_preferences: [
          { id: 'pref1', organisation_id: ORG, profile_id: 'u1', name: 'Default notification preferences', status: 'active', payload: { digest: 'daily' }, deleted_at: null },
        ],
      },
    })
    const notifications = createNotificationsModule(client)

    const muted = await notifications.mutations.setIssueNotificationsEnabled({
      organisationId: ORG,
      profileId: 'u1',
      enabled: false,
    })
    expect(muted.status).toBe('muted')
    expect(muted.payload).toEqual({ digest: 'daily', issue_notifications_enabled: false })
    expect(client.tables.user_notification_preferences).toHaveLength(1)

    const created = await notifications.mutations.setIssueNotificationsEnabled({
      organisationId: ORG,
      profileId: 'u2',
      enabled: true,
    })
    expect(created.status).toBe('active')
    expect(created.payload).toEqual({ issue_notifications_enabled: true })
    expect(client.tables.user_notification_preferences).toHaveLength(2)
  })

  it('invalidates return exactly the arrays the hooks invalidated before the migration', () => {
    const client = createKbTestClient()
    const notifications = createNotificationsModule(client)

    expect(notifications.invalidates.markRead({ organisationId: ORG, notificationId: 'n1' })).toEqual([
      ['open-kb', 'notifications', ORG],
    ])

    expect(notifications.invalidates.markAllRead({ organisationId: ORG, profileId: 'u1' })).toEqual([
      ['open-kb', 'notifications', ORG, 'u1'],
    ])

    expect(
      notifications.invalidates.setIssueNotificationsEnabled({ organisationId: ORG, profileId: 'u1', enabled: true }),
    ).toEqual([['open-kb', 'notifications', ORG, 'u1', 'preference']])
  })
})