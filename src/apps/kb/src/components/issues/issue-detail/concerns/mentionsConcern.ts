import {
  useAddIssueMention,
  useIssueMentions,
  useRemoveIssueMention,
} from '../../../../hooks/queries/issues/mentions'
import { useOrganisationMemberProfiles } from '../../../../hooks/queries/issues/memberProfiles'
import type { Issue } from '../../../../types'
import { formatProfileName } from '../../../../lib/profileFormatting'
import { useLinkListConcern } from './linkListConcern'

export const useMentionsConcern = (issue: Issue, organisationId: string) =>
  useLinkListConcern(issue, organisationId, {
    useItems: useIssueMentions,
    useOptions: (id) => useOrganisationMemberProfiles(id),
    useAdd: useAddIssueMention,
    useRemove: useRemoveIssueMention,
    linkedId: (mention) => mention.profile_id,
    optionId: (member) => member.profile_id,
    itemLabel: (mention) => formatProfileName(mention.profile),
    optionLabel: (member) => formatProfileName(member.profile),
    buildAddInput: (issue, organisationId, profileId) => ({
      organisationId,
      projectId: issue.project_id,
      issueId: issue.id,
      profileId,
    }),
    buildRemoveInput: (issue, organisationId, mentionId) => ({
      organisationId,
      issueId: issue.id,
      mentionId,
    }),
    nouns: {
      added: 'Mention added',
      removed: 'Mention removed',
      addFailed: 'Failed to add mention',
      removeFailed: 'Failed to remove mention',
    },
  })
