import type { ReactNode } from 'react'
import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { act, renderHook, waitFor } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import type { Issue, IssueInput, IssueUpdateInput } from '../../../../types'
import { issueKeys } from '../../../../api/issues/kbKeys'
import { projectKeys } from '../../../../api/projects/kbKeys'

const ORG = 'org-1'
const PROJECT = 'proj-1'

// Controlled Issue-module test double. The hooks consume only `mutations` and
// `invalidates`; the real metadata calculation is covered by the concept module test.
const { mutationsMock, invalidatesMock } = vi.hoisted(() => ({
  mutationsMock: {
    create: vi.fn(),
    update: vi.fn(),
  },
  invalidatesMock: {
    create: vi.fn(),
    update: vi.fn(),
  },
}))

vi.mock('../../../../api/issues/concepts/issue', () => ({
  createIssueModule: () => ({ mutations: mutationsMock, invalidates: invalidatesMock }),
}))

// The client seam constructs a Supabase client at import time; the double never touches
// it, so an inert object is enough here.
vi.mock('../../../../api/issues/client', () => ({ kbClient: {} }))

import { useCreateIssue, useUpdateIssue } from '../issue'

const makeIssue = (id: string): Issue =>
  ({
    id,
    organisation_id: ORG,
    project_id: PROJECT,
    team_id: null,
    sequence_id: 1,
    title: `Issue ${id}`,
    description_json: null,
    description_html: null,
    description_text: null,
    priority: 'medium',
    state_id: null,
    estimate_point_id: null,
    parent_issue_id: null,
    start_date: null,
    target_date: null,
    completed_at: null,
    archived_at: null,
    created_by: null,
    updated_by: null,
    created_at: '2026-01-01T00:00:00Z',
    updated_at: null,
    deleted_at: null,
  }) as unknown as Issue

const summary = { project_count: 1, issue_count: 0, cycle_count: 0, module_count: 0 }

const makeQueryClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })

const makeWrapper = (queryClient: QueryClient) =>
  ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={queryClient}>{children}</QueryClientProvider>
  )

const seedCaches = (queryClient: QueryClient, issueId: string) => {
  const detailKey = issueKeys.detail(ORG, issueId)
  const listKey = issueKeys.list(ORG, {})
  const activityKey = issueKeys.activities(ORG, issueId)
  const summaryKey = projectKeys.summary(ORG)
  queryClient.setQueryData(detailKey, makeIssue('stale'))
  queryClient.setQueryData(listKey, [])
  queryClient.setQueryData(activityKey, [])
  queryClient.setQueryData(summaryKey, summary)
  return { detailKey, listKey, activityKey, summaryKey }
}

describe('issue write hooks', () => {
  beforeEach(() => {
    vi.clearAllMocks()
  })

  it('create patches the detail cache and runs the declared create invalidations', async () => {
    const created = makeIssue('i-new')
    mutationsMock.create.mockResolvedValue(created)
    invalidatesMock.create.mockImplementation((input: IssueInput, issue: Issue) => [
      issueKeys.all(input.organisation_id),
      issueKeys.activities(input.organisation_id, issue.id),
      projectKeys.summary(input.organisation_id),
    ])

    const queryClient = makeQueryClient()
    const { detailKey, listKey, activityKey, summaryKey } = seedCaches(queryClient, created.id)

    const { result } = renderHook(() => useCreateIssue(), { wrapper: makeWrapper(queryClient) })
    const input: IssueInput = {
      organisation_id: ORG,
      project_id: PROJECT,
      title: 'New issue',
      priority: 'medium',
    }

    await act(async () => {
      await result.current.mutateAsync(input)
    })

    expect(mutationsMock.create).toHaveBeenCalledWith(input)
    expect(invalidatesMock.create).toHaveBeenCalledWith(input, created)
    expect(queryClient.getQueryData(detailKey)).toEqual(created)
    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true)
    expect(queryClient.getQueryState(activityKey)?.isInvalidated).toBe(true)
    expect(queryClient.getQueryState(summaryKey)?.isInvalidated).toBe(true)
  })

  it('update patches the detail cache and keeps Project summary valid', async () => {
    const updated = makeIssue('i-1')
    mutationsMock.update.mockResolvedValue(updated)
    invalidatesMock.update.mockImplementation((input: IssueUpdateInput, issue: Issue) => [
      issueKeys.all(input.organisation_id),
      issueKeys.activities(input.organisation_id, issue.id),
    ])

    const queryClient = makeQueryClient()
    const { detailKey, listKey, activityKey, summaryKey } = seedCaches(queryClient, updated.id)

    const { result } = renderHook(() => useUpdateIssue(), { wrapper: makeWrapper(queryClient) })
    const input: IssueUpdateInput = { id: updated.id, organisation_id: ORG, title: 'After' }

    await act(async () => {
      await result.current.mutateAsync(input)
    })

    expect(mutationsMock.update).toHaveBeenCalledWith(input)
    expect(invalidatesMock.update).toHaveBeenCalledWith(input, updated)
    expect(queryClient.getQueryData(detailKey)).toEqual(updated)
    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(true)
    expect(queryClient.getQueryState(activityKey)?.isInvalidated).toBe(true)
    expect(queryClient.getQueryState(summaryKey)?.isInvalidated).toBe(false)
  })

  it('a failed mutation runs no success invalidation work', async () => {
    mutationsMock.create.mockRejectedValue(new Error('write failed'))

    const queryClient = makeQueryClient()
    const { detailKey, listKey, summaryKey } = seedCaches(queryClient, 'i-new')

    const { result } = renderHook(() => useCreateIssue(), { wrapper: makeWrapper(queryClient) })

    await act(async () => {
      await result.current
        .mutateAsync({ organisation_id: ORG, project_id: PROJECT, title: 'New issue', priority: 'medium' })
        .catch(() => undefined)
    })

    await waitFor(() => expect(result.current.isError).toBe(true))
    expect(invalidatesMock.create).not.toHaveBeenCalled()
    expect(queryClient.getQueryData(detailKey)).toEqual(makeIssue('stale'))
    expect(queryClient.getQueryState(listKey)?.isInvalidated).toBe(false)
    expect(queryClient.getQueryState(summaryKey)?.isInvalidated).toBe(false)
  })
})