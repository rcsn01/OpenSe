import { useState } from 'react'
import type { Issue } from '../../../../types'
import { runIssueCommand } from '../commands'

export interface LinkListConfig<Item, Option, AddInput, RemoveInput> {
  useItems: (organisationId: string, issueId: string) => { data: Item[] | undefined }
  useOptions: (organisationId: string, projectId: string) => { data: Option[] | undefined }
  useAdd: () => { mutateAsync: (input: AddInput) => Promise<unknown>; isPending: boolean }
  useRemove: () => { mutateAsync: (input: RemoveInput) => Promise<unknown>; isPending: boolean }
  linkedId: (item: Item) => string | null
  optionId: (option: Option) => string
  itemLabel: (item: Item) => string
  optionLabel: (option: Option) => string
  buildAddInput: (issue: Issue, organisationId: string, id: string) => AddInput
  buildRemoveInput: (issue: Issue, organisationId: string, itemId: string) => RemoveInput
  nouns: { added: string; removed: string; addFailed: string; removeFailed: string }
}

export const useLinkListConcern = <Item extends { id: string }, Option, AddInput, RemoveInput>(
  issue: Issue,
  organisationId: string,
  config: LinkListConfig<Item, Option, AddInput, RemoveInput>,
) => {
  const items = config.useItems(organisationId, issue.id).data ?? []
  const options = config.useOptions(organisationId, issue.project_id).data ?? []
  const add = config.useAdd()
  const remove = config.useRemove()
  const [selectedId, setSelectedId] = useState('')
  const linkedIds = new Set(items.map(config.linkedId).filter((id): id is string => Boolean(id)))
  const available = options.filter((option) => !linkedIds.has(config.optionId(option)))

  const addSelected = async () => {
    if (!selectedId) return
    const ok = await runIssueCommand(
      add.mutateAsync(config.buildAddInput(issue, organisationId, selectedId)),
      { success: config.nouns.added, error: config.nouns.addFailed },
    )
    if (ok) setSelectedId('')
  }
  const removeItem = (itemId: string) =>
    runIssueCommand(
      remove.mutateAsync(config.buildRemoveInput(issue, organisationId, itemId)),
      { success: config.nouns.removed, error: config.nouns.removeFailed },
    )

  return {
    items,
    available,
    labeledItems: items.map((item) => ({ id: item.id, label: config.itemLabel(item) })),
    labeledOptions: available.map((option) => ({ value: config.optionId(option), label: config.optionLabel(option) })),
    selectedId,
    setSelectedId,
    addSelected,
    removeItem,
    addPending: add.isPending,
    removePending: remove.isPending,
  }
}
