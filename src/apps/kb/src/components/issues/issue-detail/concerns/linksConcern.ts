import { useState } from 'react'
import {
  useAddIssueLink,
  useIssueLinks,
  useRemoveIssueLink,
} from '../../../../hooks/queries/issues/links'
import type { Issue, IssueLinkType } from '../../../../types'
import { runIssueCommand } from '../commands'

export const useLinksConcern = (issue: Issue, organisationId: string) => {
  const { data: issueLinks = [] } = useIssueLinks(organisationId, issue.id)
  const addLink = useAddIssueLink()
  const removeLink = useRemoveIssueLink()
  const [title, setTitle] = useState('')
  const [url, setUrl] = useState('')
  const [linkType, setLinkType] = useState<IssueLinkType>('external')

  const addSelected = async () => {
    if (!url.trim()) return

    const succeeded = await runIssueCommand(
      addLink.mutateAsync({
        organisationId,
        projectId: issue.project_id,
        issueId: issue.id,
        title,
        url,
        linkType,
      }),
      { success: 'Link added', error: 'Failed to add link' },
    )
    if (succeeded) {
      setTitle('')
      setUrl('')
      setLinkType('external')
    }
  }

  const removeItem = (linkId: string) =>
    runIssueCommand(
      removeLink.mutateAsync({ organisationId, issueId: issue.id, linkId }),
      { success: 'Link removed', error: 'Failed to remove link' },
    )

  return {
    issueLinks,
    title,
    setTitle,
    url,
    setUrl,
    linkType,
    setLinkType,
    addSelected,
    removeItem,
    addPending: addLink.isPending,
    removePending: removeLink.isPending,
  }
}
