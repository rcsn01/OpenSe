import {
  useAddIssueAssignee,
  useIssueAssignees,
  useRemoveIssueAssignee,
} from '../../../../hooks/queries/issues/assignees'
import { useOrganisationMemberProfiles } from '../../../../hooks/queries/issues/memberProfiles'
import type { Issue } from '../../../../types'
import { formatProfileName } from '../../../../lib/profileFormatting'
import { useLinkListConcern } from './linkListConcern'

export const useAssigneesConcern = (issue: Issue, organisationId: string) =>
  useLinkListConcern(issue, organisationId, {
    useItems: useIssueAssignees,
    useOptions: (id) => useOrganisationMemberProfiles(id),
    useAdd: useAddIssueAssignee,
    useRemove: useRemoveIssueAssignee,
    linkedId: (assignee) => assignee.profile_id,
    optionId: (member) => member.profile_id,
    itemLabel: (assignee) => formatProfileName(assignee.profile),
    optionLabel: (member) => formatProfileName(member.profile),
    buildAddInput: (issue, organisationId, profileId) => ({
      organisationId,
      projectId: issue.project_id,
      issueId: issue.id,
      profileId,
    }),
    buildRemoveInput: (issue, organisationId, assigneeId) => ({
      organisationId,
      issueId: issue.id,
      assigneeId,
    }),
    nouns: {
      added: 'Assignee added',
      removed: 'Assignee removed',
      addFailed: 'Failed to add assignee',
      removeFailed: 'Failed to remove assignee',
    },
  })
