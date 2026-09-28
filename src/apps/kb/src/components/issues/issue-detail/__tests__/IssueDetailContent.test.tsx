import { render, screen } from '@testing-library/react'
import type { ReactNode } from 'react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  queryHookMock,
  mutationHookMock,
  updateIssueHookMock,
  authHookMock,
  recordVisitHookMock,
  recordVisitMock,
  toastSuccessMock,
  toastErrorMock,
} = vi.hoisted(() => {
  const recordVisit = vi.fn()
  return {
    queryHookMock: vi.fn(() => ({ data: [], isLoading: false })),
    mutationHookMock: vi.fn(() => ({ mutateAsync: vi.fn().mockResolvedValue({ id: 'created' }), isPending: false })),
    updateIssueHookMock: vi.fn(() => ({
      mutate: vi.fn(),
      mutateAsync: vi.fn().mockResolvedValue({ id: 'updated' }),
      isPending: false,
    })),
    authHookMock: vi.fn(() => ({ user: { id: 'profile-1', email: 'profile@example.com' } })),
    recordVisitHookMock: vi.fn(() => recordVisit),
    recordVisitMock: recordVisit,
    toastSuccessMock: vi.fn(),
    toastErrorMock: vi.fn(),
  }
})

vi.mock('@repo/shared/auth/context', () => ({ useAuth: authHookMock }))
vi.mock('sonner', () => ({ toast: { success: toastSuccessMock, error: toastErrorMock } }))
vi.mock('../../../editor', () => ({
  RichTextEditor: ({ placeholder, readOnly }: { placeholder?: string; readOnly?: boolean }) => (
    <textarea placeholder={placeholder} readOnly={readOnly} />
  ),
}))
vi.mock('../../../../hooks/queries/issues/activities', () => ({ useIssueActivities: queryHookMock }))
vi.mock('../../../../hooks/queries/issues/attachments', () => ({
  useIssueAttachments: queryHookMock,
  useUploadIssueAttachment: mutationHookMock,
  useRemoveIssueAttachment: mutationHookMock,
}))
vi.mock('../../../../hooks/queries/issues/assignees', () => ({
  useIssueAssignees: queryHookMock,
  useAddIssueAssignee: mutationHookMock,
  useRemoveIssueAssignee: mutationHookMock,
}))
vi.mock('../../../../hooks/queries/issues/blockers', () => ({
  useIssueBlockers: queryHookMock,
  useAddIssueBlocker: mutationHookMock,
  useRemoveIssueBlocker: mutationHookMock,
}))
vi.mock('../../../../hooks/queries/issues/comments', () => ({
  useIssueComments: queryHookMock,
  useCreateIssueComment: mutationHookMock,
}))
vi.mock('../../../../hooks/queries/issues/issue', () => ({
  useIssues: queryHookMock,
  useUpdateIssue: updateIssueHookMock,
}))
vi.mock('../../../../hooks/queries/issues/labelLinks', () => ({
  useIssueLabelLinks: queryHookMock,
  useAddIssueLabelLink: mutationHookMock,
  useRemoveIssueLabelLink: mutationHookMock,
}))
vi.mock('../../../../hooks/queries/issues/labels', () => ({
  useIssueLabels: queryHookMock,
  useCreateIssueLabel: mutationHookMock,
}))
vi.mock('../../../../hooks/queries/issues/links', () => ({
  useIssueLinks: queryHookMock,
  useAddIssueLink: mutationHookMock,
  useRemoveIssueLink: mutationHookMock,
}))
vi.mock('../../../../hooks/queries/issues/memberProfiles', () => ({ useOrganisationMemberProfiles: queryHookMock }))
vi.mock('../../../../hooks/queries/issues/mentions', () => ({
  useIssueMentions: queryHookMock,
  useAddIssueMention: mutationHookMock,
  useRemoveIssueMention: mutationHookMock,
}))
vi.mock('../../../../hooks/queries/issues/reactions', () => ({
  useIssueReactions: queryHookMock,
  useCommentReactions: queryHookMock,
  useAddIssueReaction: mutationHookMock,
  useRemoveIssueReaction: mutationHookMock,
  useAddCommentReaction: mutationHookMock,
  useRemoveCommentReaction: mutationHookMock,
}))
vi.mock('../../../../hooks/queries/issues/relations', () => ({
  useIssueRelations: queryHookMock,
  useAddIssueRelation: mutationHookMock,
  useRemoveIssueRelation: mutationHookMock,
}))
vi.mock('../../../../hooks/queries/issues/states', () => ({ useIssueStates: queryHookMock }))
vi.mock('../../../../hooks/queries/issues/subscribers', () => ({
  useIssueSubscribers: queryHookMock,
  useSubscribeToIssue: mutationHookMock,
  useUnsubscribeFromIssue: mutationHookMock,
}))
vi.mock('../../../../hooks/queries/issues/votes', () => ({
  useIssueVotes: queryHookMock,
  useVoteForIssue: mutationHookMock,
  useRemoveIssueVote: mutationHookMock,
}))
vi.mock('../../../../hooks/queries/usePersonal', () => ({
  useFavorites: queryHookMock,
  useAddFavorite: mutationHookMock,
  useRemoveFavorite: mutationHookMock,
  useRecordRecentVisitOnce: recordVisitHookMock,
}))
vi.mock('../../../../hooks/queries/usePlanning', () => ({
  useCycles: queryHookMock,
  useIssueCycleLinks: queryHookMock,
  useAddIssueCycleLink: mutationHookMock,
  useRemoveIssueCycleLink: mutationHookMock,
  useModules: queryHookMock,
  useIssueModuleLinks: queryHookMock,
  useAddIssueModuleLink: mutationHookMock,
  useRemoveIssueModuleLink: mutationHookMock,
  useEstimatePoints: queryHookMock,
}))
vi.mock('../../../../hooks/queries/useTeams', () => ({ useTeams: queryHookMock }))

import { IssueDetailContent } from '../IssueDetailContent'
import { ORG, issueDetailWrapper, makeIssue } from './issueDetailTestUtils'

const issue = makeIssue()

const renderIssueDetail = (props: { mode?: 'expanded' | 'pane'; hideToolbar?: boolean } = {}) => {
  const { wrapper: QueryWrapper } = issueDetailWrapper()
  const wrapper = ({ children }: { children: ReactNode }) => (
    <MemoryRouter>
      <QueryWrapper>{children}</QueryWrapper>
    </MemoryRouter>
  )
  return render(<IssueDetailContent issue={issue} organisationId={ORG} {...props} />, { wrapper })
}

beforeEach(() => {
  vi.clearAllMocks()
})

describe('IssueDetailContent', () => {
  it('renders the expanded detail surface and records the visit once', () => {
    const { container } = renderIssueDetail({ mode: 'expanded' })

    expect(screen.getByRole('link', { name: 'Back to list' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mark complete' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue(issue.title)
    expect(screen.getByRole('button', { name: 'Add dependency' })).toBeInTheDocument()
    expect(screen.getByText('Advanced properties and links')).toBeInTheDocument()
    expect(screen.getByText('Connections')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Comments' })).toBeInTheDocument()
    expect(screen.getByPlaceholderText('Add a comment')).toBeInTheDocument()
    expect(container.firstElementChild?.className).toContain('max-w-[calc(100vw-4rem)]')
    expect(recordVisitMock).toHaveBeenCalledTimes(1)
    expect(recordVisitMock).toHaveBeenCalledWith(expect.objectContaining({
      organisationId: ORG,
      profileId: 'profile-1',
      kind: 'issue',
      projectId: issue.project_id,
      issueId: issue.id,
    }))
  })

  it('preserves pane classes and hides the toolbar when requested', () => {
    const { container } = renderIssueDetail({ mode: 'pane', hideToolbar: true })

    expect(screen.queryByRole('link', { name: 'Back to list' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Mark complete' })).not.toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue(issue.title)
    expect(screen.getByText('Advanced properties and links')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Comments' })).toBeInTheDocument()
    expect(container.firstElementChild?.className).toContain('h-full')
    expect(container.firstElementChild?.className).not.toContain('max-w-[calc(100vw-4rem)]')
    expect(recordVisitMock).toHaveBeenCalledTimes(1)
  })
})
