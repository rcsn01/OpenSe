import { useState } from 'react'
import {
  useAddIssueBlocker,
  useIssueBlockers,
  useRemoveIssueBlocker,
} from '../../../../hooks/queries/issues/blockers'
import { useIssues } from '../../../../hooks/queries/issues/issue'
import type { Issue } from '../../../../types'
import { runIssueCommand } from '../commands'

export const useBlockersConcern = (issue: Issue, organisationId: string) => {
  const { data: blockers = [] } = useIssueBlockers(organisationId, issue.id)
  const { data: projectIssues = [] } = useIssues(organisationId, { project_id: issue.project_id })
  const addBlocker = useAddIssueBlocker()
  const removeBlocker = useRemoveIssueBlocker()
  const [selectedIssueId, setSelectedIssueId] = useState('')
  const blockerIssueIds = new Set(blockers.map((blocker) => blocker.blocker_issue_id).filter((id): id is string => Boolean(id)))
  const availableIssues = projectIssues.filter((projectIssue) =>
    projectIssue.id !== issue.id && !blockerIssueIds.has(projectIssue.id),
  )

  const addSelected = async () => {
    if (!selectedIssueId) return

    const succeeded = await runIssueCommand(
      addBlocker.mutateAsync({
        organisationId,
        projectId: issue.project_id,
        issueId: issue.id,
        blockerIssueId: selectedIssueId,
      }),
      { success: 'Blocker added', error: 'Failed to add blocker' },
    )
    if (succeeded) setSelectedIssueId('')
  }

  const removeItem = (blockerId: string) =>
    runIssueCommand(
      removeBlocker.mutateAsync({ organisationId, issueId: issue.id, blockerId }),
      { success: 'Blocker removed', error: 'Failed to remove blocker' },
    )

  return {
    blockers,
    availableIssues,
    selectedIssueId,
    setSelectedIssueId,
    addSelected,
    removeItem,
    addPending: addBlocker.isPending,
    removePending: removeBlocker.isPending,
  }
}
