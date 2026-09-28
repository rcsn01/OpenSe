import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { kbClient } from '../../api/client'
import { createDraftsModule } from '../../api/drafts'
import { draftKeys } from '../../api/drafts/kbKeys'
import { issueKeys } from '../../api/issues/kbKeys'
import { bindMutation } from './bindings'
import type { DraftIssueUpdateInput } from '../../types'

const draftsModule = createDraftsModule(kbClient)

// Hand-rolled queries: object-input fetchers (bindQuery demands positional ids).
export const useDraftIssues = (organisationId: string | null, profileId: string | null, enabled = true) =>
  useQuery({
    queryKey: draftKeys.list(organisationId, profileId),
    queryFn: () =>
      draftsModule.fetch.list({ organisationId: organisationId ?? '', profileId: profileId ?? '' }),
    enabled: Boolean(enabled && organisationId && profileId),
  })

export const useDraftIssue = (organisationId: string | null, draftId: string | null) =>
  useQuery({
    queryKey: draftKeys.detail(organisationId, draftId),
    queryFn: () => draftsModule.fetch.byId({ organisationId: organisationId ?? '', draftId: draftId ?? '' }),
    enabled: Boolean(organisationId && draftId),
  })

export const useCreateDraftIssue = bindMutation(draftsModule, 'create')
export const useDeleteDraftIssue = bindMutation(draftsModule, 'delete')

// Cache-writing mutations keep today's hand-rolled onSuccess (the issue.ts pattern).
export const useUpdateDraftIssue = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: DraftIssueUpdateInput) => draftsModule.mutations.update(input),
    onSuccess: async (draft, input) => {
      queryClient.setQueryData(draftKeys.detail(draft.organisation_id, draft.id), draft)
      await Promise.all(
        draftsModule.invalidates.update(input, draft).map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      )
    },
  })
}

export const usePublishDraftIssue = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: { organisationId: string; draftId: string }) => draftsModule.mutations.publish(input),
    onSuccess: async (issue, input) => {
      queryClient.setQueryData(issueKeys.detail(input.organisationId, issue.id), issue)
      await Promise.all(
        draftsModule.invalidates.publish(input).map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      )
    },
  })
}