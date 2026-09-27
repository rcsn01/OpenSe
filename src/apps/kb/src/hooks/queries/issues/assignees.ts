import { useQuery } from '@tanstack/react-query'
import { createAssigneesModule } from '../../../api/issues/concepts/assignees'
import { kbClient } from '../../../api/issues/client'
import { issueKeys } from '../../../api/issues/kbKeys'
import { bindMutation, bindQuery } from './bindings'

const assigneesModule = createAssigneesModule(kbClient)

export const useIssueAssignees = bindQuery(assigneesModule, 'forIssue')
export const useProjectIssueAssignees = bindQuery(assigneesModule, 'forProject')
export const useAddIssueAssignee = bindMutation(assigneesModule, 'add')
export const useRemoveIssueAssignee = bindMutation(assigneesModule, 'remove')

export const useIssueAssigneesForIssues = (organisationId: string | null, issueIds: string[], enabled = true) =>
  useQuery({
    queryKey: issueKeys.visibleAssignees(organisationId, issueIds),
    queryFn: () => assigneesModule.fetch.forIssues(organisationId ?? '', issueIds),
    enabled: Boolean(enabled && organisationId && issueIds.length > 0),
  })