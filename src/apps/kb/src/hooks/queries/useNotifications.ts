import { useQuery } from '@tanstack/react-query'
import { kbClient } from '../../api/client'
import { createNotificationsModule } from '../../api/notifications'
import { notificationKeys } from '../../api/notifications/kbKeys'
import { bindMutation } from './bindings'

const notificationsModule = createNotificationsModule(kbClient)

// Hand-rolled queries: object-input fetchers (bindQuery demands positional ids).
export const useNotifications = (organisationId: string | null, profileId: string | null) =>
  useQuery({
    queryKey: notificationKeys.list(organisationId, profileId),
    queryFn: () =>
      notificationsModule.fetch.list({ organisationId: organisationId ?? '', profileId: profileId ?? '' }),
    enabled: Boolean(organisationId && profileId),
  })

export const useNotificationPreference = (organisationId: string | null, profileId: string | null) =>
  useQuery({
    queryKey: notificationKeys.preference(organisationId, profileId),
    queryFn: () =>
      notificationsModule.fetch.preference({ organisationId: organisationId ?? '', profileId: profileId ?? '' }),
    enabled: Boolean(organisationId && profileId),
  })

export const useMarkNotificationRead = bindMutation(notificationsModule, 'markRead')
export const useMarkAllNotificationsRead = bindMutation(notificationsModule, 'markAllRead')
export const useSetIssueNotificationsEnabled = bindMutation(notificationsModule, 'setIssueNotificationsEnabled')