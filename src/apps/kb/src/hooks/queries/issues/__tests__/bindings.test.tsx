import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { createKbTestClient } from '../../../../api/__tests__/kbTestClient'
import { createReactionsModule } from '../../../../api/issues/concepts/reactions'
import { issueKeys } from '../../../../api/issues/kbKeys'
import { bindMutation, bindQuery } from '../bindings'

const ORG = 'org-1'
const ISSUE = 'issue-1'

const makeWrapper = (queryClient: QueryClient) =>
  ({ children }: { children: ReactNode }) => <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>

const makeQueryClient = () => new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })

describe('issue hook bindings', () => {
  it('bindQuery fetches through the concept and keeps the declared issue key', async () => {
    const client = createKbTestClient({
      tables: {
        issue_reactions: [
          { id: 'r1', organisation_id: ORG, project_id: 'p1', issue_id: ISSUE, profile_id: 'u1', name: 'eyes', created_at: '2026-01-01', deleted_at: null },
        ],
      },
    })
    const module = createReactionsModule(client)
    const useReactions = bindQuery(module, 'forIssue')
    const queryClient = makeQueryClient()
    const key = issueKeys.reactions(ORG, ISSUE)

    const { result } = renderHook(() => useReactions(ORG, ISSUE), { wrapper: makeWrapper(queryClient) })
    await waitFor(() => expect(result.current.data).toHaveLength(1))
    expect(result.current.data?.[0].id).toBe('r1')
    expect(queryClient.getQueryCache().find({ queryKey: key })).toBeDefined()
  })

  it('bindMutation invalidates every key declared by the concept', async () => {
    const client = createKbTestClient({
      currentUser: 'viewer',
      tables: {
        issue_reactions: [
          { id: 'r1', organisation_id: ORG, project_id: 'p1', issue_id: ISSUE, profile_id: 'u1', name: 'eyes', status: 'active', deleted_at: null },
        ],
        issue_activities: [],
      },
    })
    const module = createReactionsModule(client)
    const useRemoveReaction = bindMutation(module, 'remove')
    const queryClient = makeQueryClient()
    const reactionKey = issueKeys.reactions(ORG, ISSUE)
    const activityKey = issueKeys.activities(ORG, ISSUE)
    queryClient.setQueryData(reactionKey, [])
    queryClient.setQueryData(activityKey, [])

    const { result } = renderHook(() => useRemoveReaction(), { wrapper: makeWrapper(queryClient) })
    await act(async () => {
      await result.current.mutateAsync({ organisationId: ORG, issueId: ISSUE, reactionId: 'r1' })
    })

    expect(queryClient.getQueryState(reactionKey)?.isInvalidated).toBe(true)
    expect(queryClient.getQueryState(activityKey)?.isInvalidated).toBe(true)
  })
})