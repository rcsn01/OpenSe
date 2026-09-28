import { act } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const { useIssueLinksMock, useAddIssueLinkMock, useRemoveIssueLinkMock, toastSuccessMock, toastErrorMock } = vi.hoisted(() => ({
  useIssueLinksMock: vi.fn(),
  useAddIssueLinkMock: vi.fn(),
  useRemoveIssueLinkMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}))

vi.mock('../../../../hooks/queries/issues/links', () => ({
  useIssueLinks: useIssueLinksMock,
  useAddIssueLink: useAddIssueLinkMock,
  useRemoveIssueLink: useRemoveIssueLinkMock,
}))

vi.mock('sonner', () => ({ toast: { success: toastSuccessMock, error: toastErrorMock } }))

import { useLinksConcern } from '../concerns/linksConcern'
import { ORG, makeExternalLink, makeIssue, renderIssueDetailHook } from './issueDetailTestUtils'

const issue = makeIssue()
const addMutation = vi.fn()
const removeMutation = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  addMutation.mockResolvedValue({ id: 'created-link' })
  removeMutation.mockResolvedValue({ id: 'removed-link' })
  useIssueLinksMock.mockReturnValue({ data: [makeExternalLink('link-1')] })
  useAddIssueLinkMock.mockReturnValue({ mutateAsync: addMutation, isPending: false })
  useRemoveIssueLinkMock.mockReturnValue({ mutateAsync: removeMutation, isPending: false })
})

describe('useLinksConcern', () => {
  it('does not add a link when the URL is blank', async () => {
    const { result } = renderIssueDetailHook(() => useLinksConcern(issue, ORG))
    act(() => {
      result.current.setTitle('Design spec')
      result.current.setUrl('   ')
    })

    await act(async () => result.current.addSelected())

    expect(addMutation).not.toHaveBeenCalled()
  })

  it('adds the link with the original values and resets all fields only on success', async () => {
    const { result } = renderIssueDetailHook(() => useLinksConcern(issue, ORG))
    act(() => {
      result.current.setTitle('Design spec')
      result.current.setUrl('https://example.com/spec')
      result.current.setLinkType('document')
    })

    await act(async () => result.current.addSelected())

    expect(addMutation).toHaveBeenCalledWith({
      organisationId: ORG,
      projectId: issue.project_id,
      issueId: issue.id,
      title: 'Design spec',
      url: 'https://example.com/spec',
      linkType: 'document',
    })
    expect(result.current.title).toBe('')
    expect(result.current.url).toBe('')
    expect(result.current.linkType).toBe('external')
    expect(toastSuccessMock).toHaveBeenCalledWith('Link added')
  })

  it('retains all fields and reports the fallback on add failure', async () => {
    addMutation.mockRejectedValueOnce('offline')
    const { result } = renderIssueDetailHook(() => useLinksConcern(issue, ORG))
    act(() => {
      result.current.setTitle('Design spec')
      result.current.setUrl('https://example.com/spec')
      result.current.setLinkType('repository')
    })

    await act(async () => result.current.addSelected())

    expect(result.current.title).toBe('Design spec')
    expect(result.current.url).toBe('https://example.com/spec')
    expect(result.current.linkType).toBe('repository')
    expect(toastErrorMock).toHaveBeenCalledWith('Failed to add link')
  })

  it('removes an external link by row id', async () => {
    const { result } = renderIssueDetailHook(() => useLinksConcern(issue, ORG))

    await act(async () => result.current.removeItem('link-1'))

    expect(removeMutation).toHaveBeenCalledWith({ organisationId: ORG, issueId: issue.id, linkId: 'link-1' })
    expect(toastSuccessMock).toHaveBeenCalledWith('Link removed')
  })

  it('uses the removal fallback for a non-Error rejection', async () => {
    removeMutation.mockRejectedValueOnce('offline')
    const { result } = renderIssueDetailHook(() => useLinksConcern(issue, ORG))

    await act(async () => result.current.removeItem('link-1'))

    expect(toastErrorMock).toHaveBeenCalledWith('Failed to remove link')
  })
})
