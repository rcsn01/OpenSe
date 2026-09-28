// Issue subscribers (watchers) with profile enrichment (plan §4: subscribers concept).
import type { IssueSubscriber, OpenKbProfile } from '../../../types'
import type { KbClient, KbRow } from '../../client'
import { issueKeys } from '../kbKeys'
import { fireAndForget, journalIssueActivity, liveRows, profilesById, scoped, softDelete, unwrap } from '../../runtime'

export const ISSUE_SUBSCRIBER_SELECT = `
  id,
  organisation_id,
  project_id,
  issue_id,
  profile_id,
  created_by,
  created_at,
  updated_at,
  deleted_at
`

export interface SubscribeToIssueInput {
  organisationId: string
  projectId: string
  issueId: string
  profileId: string
}

export interface UnsubscribeFromIssueInput {
  organisationId: string
  issueId: string
  subscriberId: string
}

const toSubscriberRow = (row: KbRow): Omit<IssueSubscriber, 'profile'> => row as unknown as Omit<IssueSubscriber, 'profile'>

const withProfiles = (
  rows: Array<Omit<IssueSubscriber, 'profile'>>,
  profileById: Map<string, OpenKbProfile>,
): IssueSubscriber[] =>
  rows.map((row) => ({
    ...row,
    profile: row.profile_id ? profileById.get(row.profile_id) ?? null : null,
  }))

export const createSubscribersModule = (client: KbClient) => {
  const keys = {
    forIssue: issueKeys.subscribers,
  }

  const fetch = {
    forIssue: async (organisationId: string, issueId: string): Promise<IssueSubscriber[]> => {
      const rows = (await unwrap(
        liveRows(
          scoped(client.from('issue_subscribers').select(ISSUE_SUBSCRIBER_SELECT), organisationId).eq('issue_id', issueId),
        ).order('created_at', { ascending: true }),
      )).map(toSubscriberRow)

      const profileById = await profilesById(client, rows.map((row) => row.profile_id))
      return withProfiles(rows, profileById)
    },
  }

  const mutations = {
    subscribe: async (input: SubscribeToIssueInput): Promise<IssueSubscriber> => {
      const row = await unwrap(
        client
          .from('issue_subscribers')
          .insert({
            organisation_id: input.organisationId,
            project_id: input.projectId,
            issue_id: input.issueId,
            profile_id: input.profileId,
            status: 'active',
          })
          .select(ISSUE_SUBSCRIBER_SELECT)
          .single(),
      )
      const subscriber: IssueSubscriber = { ...toSubscriberRow(row), profile: null }
      await fireAndForget(
        journalIssueActivity(client, {
          organisationId: input.organisationId,
          projectId: input.projectId,
          issueId: input.issueId,
          event: 'subscriber.added',
          title: 'Started watching issue',
          entity: 'issue_subscriber',
          entityId: subscriber.id,
          current: { profile_id: input.profileId },
        }),
      )
      return subscriber
    },

    unsubscribe: async (input: UnsubscribeFromIssueInput): Promise<void> => {
      const { data } = await scoped(
        client.from('issue_subscribers').select(ISSUE_SUBSCRIBER_SELECT),
        input.organisationId,
      )
        .eq('id', input.subscriberId)
        .maybeSingle()
      const subscriber = data ? toSubscriberRow(data) : null

      await softDelete(client, 'issue_subscribers', input.organisationId, input.subscriberId)

      if (subscriber?.project_id && subscriber.issue_id) {
        await fireAndForget(
          journalIssueActivity(client, {
            organisationId: input.organisationId,
            projectId: subscriber.project_id,
            issueId: subscriber.issue_id,
            event: 'subscriber.removed',
            title: 'Stopped watching issue',
            entity: 'issue_subscriber',
            entityId: input.subscriberId,
            previous: { profile_id: subscriber.profile_id },
          }),
        )
      }
    },
  }

  const invalidates = {
    subscribe: (input: SubscribeToIssueInput) => [
      issueKeys.subscribers(input.organisationId, input.issueId),
      issueKeys.activities(input.organisationId, input.issueId),
    ],
    unsubscribe: (input: UnsubscribeFromIssueInput) => [
      issueKeys.subscribers(input.organisationId, input.issueId),
      issueKeys.activities(input.organisationId, input.issueId),
    ],
  }

  return { keys, fetch, mutations, invalidates }
}