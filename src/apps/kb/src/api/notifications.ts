// Notifications (tables notifications / user_notification_preferences) — the
// per-profile inbox and its preference row (plan §3.7 recipe).
import type { KbClient } from './client'
import { liveRows, scoped, unwrap } from './runtime'
import { notificationKeys } from './notifications/kbKeys'
import type { OpenKbNotification, OpenKbNotificationPreference } from '../types'

const NOTIFICATION_SELECT = `
  id,
  organisation_id,
  project_id,
  issue_id,
  profile_id,
  actor_profile_id,
  name,
  title,
  description_text,
  status,
  payload,
  created_by,
  created_at,
  updated_at,
  deleted_at
`

const NOTIFICATION_PREFERENCE_SELECT = `
  id,
  organisation_id,
  profile_id,
  name,
  status,
  payload,
  created_by,
  created_at,
  updated_at,
  deleted_at
`

export const createNotificationsModule = (client: KbClient) => {
  const fetch = {
    list: async ({
      organisationId,
      profileId,
    }: {
      organisationId: string
      profileId: string
    }): Promise<OpenKbNotification[]> => {
      const rows = await unwrap(
        liveRows(
          scoped(client.from('notifications').select(NOTIFICATION_SELECT), organisationId).eq(
            'profile_id',
            profileId,
          ),
        )
          .order('created_at', { ascending: false })
          .limit(100),
      )
      return (rows ?? []) as unknown as OpenKbNotification[]
    },
    preference: async ({
      organisationId,
      profileId,
    }: {
      organisationId: string
      profileId: string
    }): Promise<OpenKbNotificationPreference | null> => {
      const row = await unwrap(
        liveRows(
          scoped(client.from('user_notification_preferences').select(NOTIFICATION_PREFERENCE_SELECT), organisationId),
        )
          .eq('profile_id', profileId)
          .maybeSingle(),
      )
      return (row ?? null) as OpenKbNotificationPreference | null
    },
  }

  const mutations = {
    markRead: async ({ organisationId, notificationId }: { organisationId: string; notificationId: string }) => {
      const { error } = await client
        .from('notifications')
        .update({ status: 'read' })
        .eq('organisation_id', organisationId)
        .eq('id', notificationId)

      if (error) throw error
    },
    markAllRead: async ({ organisationId, profileId }: { organisationId: string; profileId: string }) => {
      const { error } = await client
        .from('notifications')
        .update({ status: 'read' })
        .eq('organisation_id', organisationId)
        .eq('profile_id', profileId)
        .eq('status', 'unread')
        .is('deleted_at', null)

      if (error) throw error
    },
    setIssueNotificationsEnabled: async ({
      organisationId,
      profileId,
      enabled,
    }: {
      organisationId: string
      profileId: string
      enabled: boolean
    }): Promise<OpenKbNotificationPreference> => {
      const existing = await fetch.preference({ organisationId, profileId })
      const payload = {
        ...(existing?.payload ?? {}),
        issue_notifications_enabled: enabled,
      }

      if (existing) {
        const row = await unwrap(
          client
            .from('user_notification_preferences')
            .update({
              payload,
              status: enabled ? 'active' : 'muted',
            })
            .eq('organisation_id', organisationId)
            .eq('id', existing.id)
            .select(NOTIFICATION_PREFERENCE_SELECT)
            .single(),
        )
        return row as OpenKbNotificationPreference
      }

      const row = await unwrap(
        client
          .from('user_notification_preferences')
          .insert({
            organisation_id: organisationId,
            profile_id: profileId,
            name: 'Default notification preferences',
            status: enabled ? 'active' : 'muted',
            payload,
          })
          .select(NOTIFICATION_PREFERENCE_SELECT)
          .single(),
      )
      return row as OpenKbNotificationPreference
    },
  }

  const invalidates = {
    markRead: (input: { organisationId: string; notificationId: string }) => [
      notificationKeys.all(input.organisationId),
    ],
    markAllRead: (input: { organisationId: string; profileId: string }) => [
      notificationKeys.list(input.organisationId, input.profileId),
    ],
    setIssueNotificationsEnabled: (input: { organisationId: string; profileId: string; enabled: boolean }) => [
      notificationKeys.preference(input.organisationId, input.profileId),
    ],
  }

  return { fetch, mutations, invalidates }
}