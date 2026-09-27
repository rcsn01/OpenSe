import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import type { IssueFilters, IssueInput, IssueUpdateInput } from '../../../types'
import { createIssueModule } from '../../../api/issues/concepts/issue'
import { kbClient } from '../../../api/issues/client'
import { issueKeys } from '../../../api/issues/kbKeys'
import { projectKeys } from '../useProjects'
import { bindQuery } from './bindings'

const issueModule = createIssueModule(kbClient)

export const useIssues = (organisationId: string | null, filters?: IssueFilters, enabled = true) =>
  useQuery({
    queryKey: issueKeys.list(organisationId, filters),
    queryFn: () => issueModule.fetch.list(organisationId ?? '', filters),
    enabled: Boolean(enabled && organisationId),
  })

export const useIssue = bindQuery(issueModule, 'byId')

export const useCreateIssue = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: IssueInput) => issueModule.mutations.create(input),
    onSuccess: async (issue, input) => {
      queryClient.setQueryData(issueKeys.detail(input.organisation_id, issue.id), issue)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: issueKeys.all(input.organisation_id) }),
        queryClient.invalidateQueries({ queryKey: issueKeys.activities(input.organisation_id, issue.id) }),
        queryClient.invalidateQueries({ queryKey: projectKeys.summary(input.organisation_id) }),
      ])
    },
  })
}

export const useUpdateIssue = () => {
  const queryClient = useQueryClient()
  return useMutation({
    mutationFn: (input: IssueUpdateInput) => issueModule.mutations.update(input),
    onSuccess: async (issue, input) => {
      queryClient.setQueryData(issueKeys.detail(input.organisation_id, issue.id), issue)
      await Promise.all([
        queryClient.invalidateQueries({ queryKey: issueKeys.all(input.organisation_id) }),
        queryClient.invalidateQueries({ queryKey: issueKeys.activities(input.organisation_id, issue.id) }),
      ])
    },
  })
}