import { act } from '@testing-library/react'
import { beforeEach, describe, expect, it, vi } from 'vitest'

const {
  useAddIssueModuleLinkMock,
  useIssueModuleLinksMock,
  useModulesMock,
  useRemoveIssueModuleLinkMock,
  toastSuccessMock,
  toastErrorMock,
} = vi.hoisted(() => ({
  useAddIssueModuleLinkMock: vi.fn(),
  useIssueModuleLinksMock: vi.fn(),
  useModulesMock: vi.fn(),
  useRemoveIssueModuleLinkMock: vi.fn(),
  toastSuccessMock: vi.fn(),
  toastErrorMock: vi.fn(),
}))

vi.mock('../../../../hooks/queries/usePlanning', () => ({
  useAddIssueModuleLink: useAddIssueModuleLinkMock,
  useIssueModuleLinks: useIssueModuleLinksMock,
  useModules: useModulesMock,
  useRemoveIssueModuleLink: useRemoveIssueModuleLinkMock,
}))

vi.mock('sonner', () => ({ toast: { success: toastSuccessMock, error: toastErrorMock } }))

import { useModuleLinksConcern } from '../concerns/moduleLinksConcern'
import {
  ORG,
  makeIssue,
  makeModule,
  makeModuleLink,
  renderIssueDetailHook,
} from './issueDetailTestUtils'

const issue = makeIssue()
const linkedModule = makeModule('module-1')
const availableModule = makeModule('module-2')
const moduleLink = makeModuleLink('module-link-1', linkedModule.id, linkedModule)
const addMutation = vi.fn()
const removeMutation = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  addMutation.mockResolvedValue({ id: 'created-link' })
  removeMutation.mockResolvedValue({ id: 'removed-link' })
  useIssueModuleLinksMock.mockReturnValue({ data: [moduleLink] })
  useModulesMock.mockReturnValue({ data: [linkedModule, availableModule] })
  useAddIssueModuleLinkMock.mockReturnValue({ mutateAsync: addMutation, isPending: false })
  useRemoveIssueModuleLinkMock.mockReturnValue({ mutateAsync: removeMutation, isPending: false })
})

describe('useModuleLinksConcern', () => {
  it('filters already linked modules and exposes sidebar labels', () => {
    const { result } = renderIssueDetailHook(() => useModuleLinksConcern(issue, ORG))

    expect(result.current.items).toEqual([moduleLink])
    expect(result.current.available).toEqual([availableModule])
    expect(result.current.labeledItems).toEqual([{ id: moduleLink.id, label: linkedModule.name }])
    expect(result.current.labeledOptions).toEqual([{ value: availableModule.id, label: availableModule.name }])
  })

  it('guards an empty selection without mutating', async () => {
    const { result } = renderIssueDetailHook(() => useModuleLinksConcern(issue, ORG))

    await act(async () => result.current.addSelected())

    expect(addMutation).not.toHaveBeenCalled()
    expect(toastSuccessMock).not.toHaveBeenCalled()
    expect(toastErrorMock).not.toHaveBeenCalled()
  })

  it('adds with the original payload, success toast, and success-only reset', async () => {
    const { result } = renderIssueDetailHook(() => useModuleLinksConcern(issue, ORG))
    act(() => result.current.setSelectedId(availableModule.id))

    await act(async () => result.current.addSelected())

    expect(addMutation).toHaveBeenCalledWith({
      organisationId: ORG,
      projectId: issue.project_id,
      issueId: issue.id,
      moduleId: availableModule.id,
    })
    expect(toastSuccessMock).toHaveBeenCalledWith('Module added')
    expect(result.current.selectedId).toBe('')
  })

  it('removes by link id with the original payload and toast', async () => {
    const { result } = renderIssueDetailHook(() => useModuleLinksConcern(issue, ORG))

    await act(async () => result.current.removeItem(moduleLink.id))

    expect(removeMutation).toHaveBeenCalledWith({ organisationId: ORG, linkId: moduleLink.id })
    expect(toastSuccessMock).toHaveBeenCalledWith('Module removed')
  })
})
