import { act } from '@testing-library/react'
import type { ChangeEvent } from 'react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { useIssueAttachmentsMock, useUploadIssueAttachmentMock, useRemoveIssueAttachmentMock, toastSuccessMock, toastErrorMock } = vi.hoisted(() => ({
  useIssueAttachmentsMock: vi.fn(),
  useUploadIssueAttachmentMock: vi.fn(),
  useRemoveIssueAttachmentMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}))

vi.mock('../../../../hooks/queries/issues/attachments', () => ({
  useIssueAttachments: useIssueAttachmentsMock,
  useUploadIssueAttachment: useUploadIssueAttachmentMock,
  useRemoveIssueAttachment: useRemoveIssueAttachmentMock,
}))

vi.mock('sonner', () => ({ toast: { success: toastSuccessMock, error: toastErrorMock } }))

import { useAttachmentsConcern } from '../concerns/attachmentsConcern'
import { ORG, makeAttachment, makeIssue, renderIssueDetailHook } from './issueDetailTestUtils'

const issue = makeIssue()
const uploadMutation = vi.fn()
const removeMutation = vi.fn()
const file = new File(['attachment contents'], 'notes.txt', { type: 'text/plain' })

const selectFile = (onChange: (event: ChangeEvent<HTMLInputElement>) => void, selectedFile: File | null) => {
  const files = selectedFile ? [selectedFile] as unknown as FileList : null
  onChange({ target: { files } } as unknown as ChangeEvent<HTMLInputElement>)
}

beforeEach(() => {
  vi.clearAllMocks()
  useIssueAttachmentsMock.mockReturnValue({ data: [], isLoading: false })
  uploadMutation.mockResolvedValue({ id: 'uploaded-attachment' })
  removeMutation.mockResolvedValue({ id: 'removed-attachment' })
  useUploadIssueAttachmentMock.mockReturnValue({ mutateAsync: uploadMutation, isPending: false })
  useRemoveIssueAttachmentMock.mockReturnValue({ mutateAsync: removeMutation, isPending: false })
})

describe('useAttachmentsConcern', () => {
  it('reads issue attachments and preserves cached rows after a refetch error', () => {
    const attachment = makeAttachment('attachment-1')
    useIssueAttachmentsMock.mockReturnValue({
      data: [attachment],
      isLoading: false,
      isError: true,
      error: new Error('offline'),
    })

    const { result } = renderIssueDetailHook(() => useAttachmentsConcern(issue, ORG))

    expect(useIssueAttachmentsMock).toHaveBeenCalledWith(ORG, issue.id)
    expect(result.current.attachments).toEqual([attachment])
    expect(result.current.attachmentsLoading).toBe(false)
  })

  it('forwards loading and defaults undefined query data to an empty list', () => {
    useIssueAttachmentsMock.mockReturnValue({ data: undefined, isLoading: true })
    const { result, rerender } = renderIssueDetailHook(() => useAttachmentsConcern(issue, ORG))

    expect(result.current.attachments).toEqual([])
    expect(result.current.attachmentsLoading).toBe(true)

    useIssueAttachmentsMock.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
      error: new Error('offline'),
    })
    rerender()

    expect(result.current.attachments).toEqual([])
    expect(result.current.attachmentsLoading).toBe(false)
  })

  it('does not upload without a selected file', async () => {
    const { result } = renderIssueDetailHook(() => useAttachmentsConcern(issue, ORG))

    await act(async () => result.current.uploadSelected())

    expect(uploadMutation).not.toHaveBeenCalled()
    expect(toastSuccessMock).not.toHaveBeenCalled()
  })

  it('uploads the selected file and resets the input only after success', async () => {
    const { result } = renderIssueDetailHook(() => useAttachmentsConcern(issue, ORG))
    act(() => selectFile(result.current.handleFileChange, file))

    await act(async () => result.current.uploadSelected())

    expect(uploadMutation).toHaveBeenCalledWith({
      organisation_id: ORG,
      project_id: issue.project_id,
      issue_id: issue.id,
      file,
    })
    expect(result.current.selectedFile).toBeNull()
    expect(result.current.fileInputKey).toBe(1)
    expect(toastSuccessMock).toHaveBeenCalledWith('Attachment uploaded')
  })

  it('retains the selected file and input key when upload fails', async () => {
    uploadMutation.mockRejectedValueOnce('offline')
    const { result } = renderIssueDetailHook(() => useAttachmentsConcern(issue, ORG))
    act(() => selectFile(result.current.handleFileChange, file))

    await act(async () => result.current.uploadSelected())

    expect(result.current.selectedFile).toBe(file)
    expect(result.current.fileInputKey).toBe(0)
    expect(toastErrorMock).toHaveBeenCalledWith('Failed to upload attachment')
  })

  it('removes by attachment id and storage path', async () => {
    const { result } = renderIssueDetailHook(() => useAttachmentsConcern(issue, ORG))

    await act(async () => result.current.remove('attachment-1', 'issues/notes.txt'))

    expect(removeMutation).toHaveBeenCalledWith({
      organisationId: ORG,
      issueId: issue.id,
      attachmentId: 'attachment-1',
      storagePath: 'issues/notes.txt',
    })
    expect(toastSuccessMock).toHaveBeenCalledWith('Attachment removed')
  })

  it('uses the removal fallback for a non-Error rejection', async () => {
    removeMutation.mockRejectedValueOnce('offline')
    const { result } = renderIssueDetailHook(() => useAttachmentsConcern(issue, ORG))

    await act(async () => result.current.remove('attachment-1'))

    expect(toastErrorMock).toHaveBeenCalledWith('Failed to remove attachment')
  })
})
