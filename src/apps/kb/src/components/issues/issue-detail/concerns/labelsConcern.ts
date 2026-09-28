import { useState } from 'react'
import { useAddIssueLabelLink, useIssueLabelLinks, useRemoveIssueLabelLink } from '../../../../hooks/queries/issues/labelLinks'
import { useCreateIssueLabel, useIssueLabels } from '../../../../hooks/queries/issues/labels'
import type { Issue } from '../../../../types'
import { runIssueCommand } from '../commands'
import { useLinkListConcern } from './linkListConcern'

export const useLabelsConcern = (issue: Issue, organisationId: string) => {
  const addLabelLink = useAddIssueLabelLink()
  const createLabel = useCreateIssueLabel()
  const [newLabelName, setNewLabelName] = useState('')
  const [newLabelColor, setNewLabelColor] = useState('#64748b')
  const links = useLinkListConcern(issue, organisationId, {
    useItems: useIssueLabelLinks,
    useOptions: useIssueLabels,
    useAdd: () => addLabelLink,
    useRemove: useRemoveIssueLabelLink,
    linkedId: (link) => link.label_id,
    optionId: (label) => label.id,
    itemLabel: (link) => link.label?.name ?? 'Unknown label',
    optionLabel: (label) => label.name,
    buildAddInput: (issue, organisationId, labelId) => ({
      organisationId,
      projectId: issue.project_id,
      issueId: issue.id,
      labelId,
    }),
    buildRemoveInput: (issue, organisationId, linkId) => ({
      organisationId,
      issueId: issue.id,
      linkId,
    }),
    nouns: {
      added: 'Label added',
      removed: 'Label removed',
      addFailed: 'Failed to add label',
      removeFailed: 'Failed to remove label',
    },
  })

  const createAndLink = async () => {
    if (!newLabelName.trim()) return

    const created = await runIssueCommand(
      (async () => {
        const label = await createLabel.mutateAsync({
          organisation_id: organisationId,
          project_id: issue.project_id,
          name: newLabelName,
          color: newLabelColor,
        })
        await addLabelLink.mutateAsync({
          organisationId,
          projectId: issue.project_id,
          issueId: issue.id,
          labelId: label.id,
        })
      })(),
      { success: 'Label created', error: 'Failed to create label' },
    )
    if (created) setNewLabelName('')
  }

  return {
    ...links,
    newLabelName,
    setNewLabelName,
    newLabelColor,
    setNewLabelColor,
    createAndLink,
    createPending: createLabel.isPending,
  }
}
