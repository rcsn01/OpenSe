import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import type { ReactNode } from 'react'
import type { IssueAttachment } from '../../../../types'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'

type AttachmentQueryResult = {
  data: IssueAttachment[] | undefined
  isLoading: boolean
  isError?: boolean
  error?: Error | null
}

const {
  queryHookMock,
  attachmentsQueryMock,
  uploadMutationMock,
  removeMutationMock,
  uploadMutationHookMock,
  removeMutationHookMock,
  mutationHookMock,
  updateIssueHookMock,
  authHookMock,
  recordVisitHookMock,
  recordVisitMock,
  toastSuccessMock,
  toastErrorMock,
} = vi.hoisted(() => {
  const recordVisit = vi.fn()
  const uploadMutation = vi.fn().mockResolvedValue({ id: 'uploaded-attachment' })
  const removeMutation = vi.fn().mockResolvedValue({ id: 'removed-attachment' })
  return {
    queryHookMock: vi.fn(() => ({ data: [], isLoading: false })),
    attachmentsQueryMock: vi.fn<() => AttachmentQueryResult>(() => ({ data: [], isLoading: false })),
    uploadMutationMock: uploadMutation,
    removeMutationMock: removeMutation,
    uploadMutationHookMock: vi.fn(() => ({ mutateAsync: uploadMutation, isPending: false })),
    removeMutationHookMock: vi.fn(() => ({ mutateAsync: removeMutation, isPending: false })),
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
  useIssueAttachments: attachmentsQueryMock,
  useUploadIssueAttachment: uploadMutationHookMock,
  useRemoveIssueAttachment: removeMutationHookMock,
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
import { ORG, issueDetailWrapper, makeAttachment, makeIssue } from './issueDetailTestUtils'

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
  attachmentsQueryMock.mockReturnValue({ data: [], isLoading: false })
})

const openAdvancedProperties = () => fireEvent.click(screen.getByText('Advanced properties and links'))

describe('IssueDetailContent', () => {
  it('renders the advanced properties controls without a second Attachment workflow', () => {
    const { container } = renderIssueDetail()

    openAdvancedProperties()

    expect(screen.getByText('Team')).toBeVisible()
    expect(screen.getByText('Estimate')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Watch' })).toBeVisible()
    expect(screen.queryByLabelText('Issue attachment')).not.toBeInTheDocument()
    expect(screen.getByLabelText('Choose attachment')).toBeInTheDocument()
    expect(screen.getAllByText('Attachments', { exact: true })).toHaveLength(1)
    expect(container.querySelectorAll('input[type="file"]')).toHaveLength(1)
  })

  it('renders a populated Attachment once in the primary section', () => {
    const fileName = 'shared-attachment.txt'
    const signedUrl = 'https://example.test/attachment'
    attachmentsQueryMock.mockReturnValue({
      data: [makeAttachment('attachment-1', { name: fileName, signed_url: signedUrl })],
      isLoading: false,
    })
    renderIssueDetail()

    expect(attachmentsQueryMock).toHaveBeenCalledTimes(1)
    expect(attachmentsQueryMock).toHaveBeenCalledWith(ORG, issue.id)

    openAdvancedProperties()

    expect(screen.getAllByText('Attachments', { exact: true })).toHaveLength(1)
    expect(screen.getAllByText(fileName)).toHaveLength(1)
    expect(screen.getByRole('link', { name: 'Open attachment' })).toHaveAttribute('href', signedUrl)

    const advancedProperties = screen.getByText('Advanced properties and links').closest('details')
    expect(advancedProperties).not.toBeNull()
    const advanced = within(advancedProperties!)
    expect(advanced.queryByText('Attachments', { exact: true })).not.toBeInTheDocument()
    expect(advanced.queryByLabelText('Issue attachment')).not.toBeInTheDocument()
    expect(advanced.queryByText(fileName)).not.toBeInTheDocument()
    expect(advanced.queryByRole('button', { name: 'Upload' })).not.toBeInTheDocument()
    expect(advanced.queryByRole('link', { name: 'Download attachment' })).not.toBeInTheDocument()
    expect(advanced.queryByRole('button', { name: 'Remove attachment' })).not.toBeInTheDocument()
  })

  it('shows the primary empty state after an initial query error', () => {
    attachmentsQueryMock.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error('offline'),
    })
    renderIssueDetail()

    openAdvancedProperties()

    expect(screen.getAllByText('Attachments', { exact: true })).toHaveLength(1)
    expect(screen.getAllByText('No attachments.')).toHaveLength(1)
    expect(screen.queryByText('Loading attachments...')).not.toBeInTheDocument()
  })

  it('shows one loading state without empty-state text', () => {
    attachmentsQueryMock.mockReturnValue({ data: undefined, isLoading: true })
    renderIssueDetail()

    openAdvancedProperties()

    expect(screen.getAllByText('Attachments', { exact: true })).toHaveLength(1)
    expect(screen.getAllByText('Loading attachments...')).toHaveLength(1)
    expect(screen.queryByText('No attachments.')).not.toBeInTheDocument()
  })

  it('uploads a selected file through the primary Attachment section', async () => {
    const file = new File(['attachment contents'], 'new-upload.txt', { type: 'text/plain' })
    const user = userEvent.setup()
    renderIssueDetail()

    const attachmentSection = screen.getByRole('heading', { name: 'Attachments' }).closest('section')
    expect(attachmentSection).not.toBeNull()
    const primaryAttachmentSection = within(attachmentSection!)
    await user.upload(primaryAttachmentSection.getByLabelText('Choose attachment'), file)
    await user.click(primaryAttachmentSection.getByRole('button', { name: 'Upload' }))

    await waitFor(() => expect(uploadMutationMock).toHaveBeenCalledWith({
      organisation_id: ORG,
      project_id: issue.project_id,
      issue_id: issue.id,
      file,
    }))
  })

  it('removes a listed Attachment through the primary section', async () => {
    const attachment = makeAttachment('attachment-2', { name: 'remove-me.txt' })
    attachmentsQueryMock.mockReturnValue({ data: [attachment], isLoading: false })
    renderIssueDetail()

    const attachmentSection = screen.getByRole('heading', { name: 'Attachments' }).closest('section')
    expect(attachmentSection).not.toBeNull()
    fireEvent.click(within(attachmentSection!).getByRole('button', { name: 'Remove attachment' }))

    await waitFor(() => expect(removeMutationMock).toHaveBeenCalledWith({
      organisationId: ORG,
      issueId: issue.id,
      attachmentId: attachment.id,
      storagePath: attachment.metadata.storage_path,
    }))
    expect(within(attachmentSection!).queryByRole('link', { name: 'Open attachment' })).not.toBeInTheDocument()
  })

  it('renders the expanded detail surface and records the visit once', () => {
    const { container } = renderIssueDetail({ mode: 'expanded' })

    expect(screen.getByRole('link', { name: 'Back to list' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Mark complete' })).toBeInTheDocument()
    expect(screen.getByRole('textbox', { name: 'Title' })).toHaveValue(issue.title)
    expect(screen.getByRole('button', { name: 'Add dependency' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add assignee' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Share' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'More issue actions' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add project metadata' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Subtasks' })).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Add subtask' })).not.toBeInTheDocument()
    expect(screen.queryByText('Type to add a subtask...')).not.toBeInTheDocument()
    const projectsSection = screen.getByRole('heading', { name: 'Projects' }).closest('section')
    expect(projectsSection).not.toBeNull()
    expect(within(projectsSection!).getByText('Project 1')).toBeInTheDocument()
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
