import { useState } from 'react'
import {
  useAddIssueRelation,
  useIssueRelations,
  useRemoveIssueRelation,
} from '../../../../hooks/queries/issues/relations'
import { useIssues } from '../../../../hooks/queries/issues/issue'
import type { Issue, IssueRelationType } from '../../../../types'
import { runIssueCommand } from '../commands'

export const useRelationsConcern = (issue: Issue, organisationId: string) => {
  const { data: relations = [] } = useIssueRelations(organisationId, issue.id)
  const { data: projectIssues = [] } = useIssues(organisationId, { project_id: issue.project_id })
  const addRelation = useAddIssueRelation()
  const removeRelation = useRemoveIssueRelation()
  const [selectedIssueId, setSelectedIssueId] = useState('')
  const [relationType, setRelationType] = useState<IssueRelationType>('related')
  const relationIssueKeys = new Set(relations.map((relation) => `${relation.related_issue_id}:${relation.relation_type}`))
  const availableIssues = projectIssues.filter((projectIssue) =>
    projectIssue.id !== issue.id && !relationIssueKeys.has(`${projectIssue.id}:${relationType}`),
  )

  const addSelected = async () => {
    if (!selectedIssueId) return

    const succeeded = await runIssueCommand(
      addRelation.mutateAsync({
        organisationId,
        projectId: issue.project_id,
        issueId: issue.id,
        relatedIssueId: selectedIssueId,
        relationType,
      }),
      { success: 'Relation added', error: 'Failed to add relation' },
    )
    if (succeeded) setSelectedIssueId('')
  }

  const removeItem = (relationId: string) =>
    runIssueCommand(
      removeRelation.mutateAsync({ organisationId, issueId: issue.id, relationId }),
      { success: 'Relation removed', error: 'Failed to remove relation' },
    )

  return {
    relations,
    availableIssues,
    selectedIssueId,
    setSelectedIssueId,
    relationType,
    setRelationType,
    addSelected,
    removeItem,
    addPending: addRelation.isPending,
    removePending: removeRelation.isPending,
  }
}
