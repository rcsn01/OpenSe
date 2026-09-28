// Issue mentions with profile enrichment and direct mention notification (plan §4: mentions concept).
import type { IssueMention } from '../../../types'
import type { KbClient, KbRow } from '../../client'
import { issueKeys } from '../kbKeys'
import {
  fireAndForget,
  journalIssueActivity,
  liveRows,
  notifyMentionedProfile,
  profilesById,
  scoped,
  softDelete,
  unwrap,
} from '../../runtime'

export const ISSUE_MENTION_SELECT = `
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

export interface AddIssueMentionInput {
  organisationId: string
  projectId: string
  issueId: string
  profileId: string
}

export interface RemoveIssueMentionInput {
  organisationId: string
  issueId: string
  mentionId: string
}

const toMentionRow = (row: KbRow): Omit<IssueMention, 'profile'> => row as unknown as Omit<IssueMention, 'profile'>

export const createMentionsModule = (client: KbClient) => {
  const keys = {
    forIssue: issueKeys.mentions,
  }

  const fetch = {
    forIssue: async (organisationId: string, issueId: string): Promise<IssueMention[]> => {
      const rows = (await unwrap(
        liveRows(
          scoped(client.from('issue_mentions').select(ISSUE_MENTION_SELECT), organisationId).eq('issue_id', issueId),
        ).order('created_at', { ascending: true }),
      )).map(toMentionRow)

      const mentionedProfilesById = await profilesById(client, rows.map((row) => row.profile_id))
      return rows.map((row) => ({
        ...row,
        profile: mentionedProfilesById.get(row.profile_id ?? '') ?? null,
      }))
    },
  }

  const mutations = {
    add: async (input: AddIssueMentionInput): Promise<IssueMention> => {
      const row = await unwrap(
        client
          .from('issue_mentions')
          .insert({
            organisation_id: input.organisationId,
            project_id: input.projectId,
            issue_id: input.issueId,
            profile_id: input.profileId,
            status: 'active',
          })
          .select(ISSUE_MENTION_SELECT)
          .single(),
      ).then((data) => toMentionRow(data))

      const mention: IssueMention = { ...row, profile: null }
      await fireAndForget(
        journalIssueActivity(client, {
          organisationId: input.organisationId,
          projectId: input.projectId,
          issueId: input.issueId,
          event: 'mention.added',
          title: 'Mentioned teammate',
          entity: 'issue_mention',
          entityId: mention.id,
          current: { profile_id: input.profileId },
        }),
      )
      await notifyMentionedProfile(client, {
        organisationId: input.organisationId,
        projectId: input.projectId,
        issueId: input.issueId,
        profileId: input.profileId,
        title: 'You were mentioned on an issue',
      })
      return mention
    },

    remove: async (input: RemoveIssueMentionInput): Promise<void> => {
      const { data } = await scoped(
        client.from('issue_mentions').select(ISSUE_MENTION_SELECT),
        input.organisationId,
      )
        .eq('id', input.mentionId)
        .maybeSingle()
      const mention = data ? toMentionRow(data) : null

      await softDelete(client, 'issue_mentions', input.organisationId, input.mentionId)

      if (mention?.project_id && mention.issue_id) {
        await fireAndForget(
          journalIssueActivity(client, {
            organisationId: input.organisationId,
            projectId: mention.project_id,
            issueId: mention.issue_id,
            event: 'mention.removed',
            title: 'Removed mention',
            entity: 'issue_mention',
            entityId: input.mentionId,
            previous: { profile_id: mention.profile_id },
          }),
        )
      }
    },
  }

  const invalidates = {
    add: (input: AddIssueMentionInput) => [
      issueKeys.mentions(input.organisationId, input.issueId),
      issueKeys.activities(input.organisationId, input.issueId),
    ],
    remove: (input: RemoveIssueMentionInput) => [
      issueKeys.mentions(input.organisationId, input.issueId),
      issueKeys.activities(input.organisationId, input.issueId),
    ],
  }

  return { keys, fetch, mutations, invalidates }
}