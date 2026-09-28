import { createContext, useContext, useState } from 'react'
import type { Dispatch, ReactNode, SetStateAction } from 'react'
import { toast } from 'sonner'
import type { RichTextEditorValue } from '../../editor'
import { richTextToPayload } from '../../editor/richTextPayload'
import { useUpdateIssue } from '../../../hooks/queries/issues/issue'
import { useIssueStates } from '../../../hooks/queries/issues/states'
import { isIssueComplete } from '../../../lib/issueCompletion'
import type { Issue, IssuePriority, IssueState } from '../../../types'
import { runIssueCommand } from './commands'

export type IssueDraft = {
  title: string
  setTitle: Dispatch<SetStateAction<string>>
  priority: IssuePriority
  setPriority: Dispatch<SetStateAction<IssuePriority>>
  stateId: string
  setStateId: Dispatch<SetStateAction<string>>
  teamId: string
  setTeamId: Dispatch<SetStateAction<string>>
  estimatePointId: string
  setEstimatePointId: Dispatch<SetStateAction<string>>
  setDescription: Dispatch<SetStateAction<RichTextEditorValue>>
  states: IssueState[]
  save: () => Promise<boolean> | undefined
  markComplete: () => Promise<void>
  isComplete: boolean
  savePending: boolean
  completePending: boolean
}

const IssueDraftContext = createContext<IssueDraft | null>(null)

export const IssueDraftProvider = ({
  issue,
  organisationId,
  children,
}: {
  issue: Issue
  organisationId: string
  children: ReactNode
}) => {
  const [title, setTitle] = useState(issue.title)
  const [priority, setPriority] = useState<IssuePriority>(issue.priority)
  const [stateId, setStateId] = useState(issue.state_id ?? '')
  const [teamId, setTeamId] = useState(issue.team_id ?? '')
  const [estimatePointId, setEstimatePointId] = useState(issue.estimate_point_id ?? '')
  const [description, setDescription] = useState<RichTextEditorValue>({
    json: issue.description_json,
    html: issue.description_html ?? '',
    text: issue.description_text ?? '',
  })
  const { data: states = [] } = useIssueStates(organisationId, issue.project_id)
  const updateIssue = useUpdateIssue()
  const completedState = states.find((state) => state.group_key === 'completed') ?? null
  const isComplete = isIssueComplete(issue) || Boolean(
    stateId && states.find((state) => state.id === stateId)?.group_key === 'completed',
  )

  const save = () => {
    if (!title.trim()) return
    return runIssueCommand(
      updateIssue.mutateAsync({
        id: issue.id,
        organisation_id: organisationId,
        title,
        priority,
        state_id: stateId || null,
        team_id: teamId || null,
        estimate_point_id: estimatePointId || null,
        ...richTextToPayload(description),
      }),
      { success: 'Issue updated', error: 'Failed to update issue' },
    )
  }

  const markComplete = async () => {
    if (!completedState) {
      toast.error('No completed state is configured for this project')
      return
    }

    const succeeded = await runIssueCommand(
      updateIssue.mutateAsync({ id: issue.id, organisation_id: organisationId, state_id: completedState.id }),
      { success: 'Task marked complete', error: 'Failed to mark task complete' },
    )
    if (succeeded) setStateId(completedState.id)
  }

  const value: IssueDraft = {
    title,
    setTitle,
    priority,
    setPriority,
    stateId,
    setStateId,
    teamId,
    setTeamId,
    estimatePointId,
    setEstimatePointId,
    setDescription,
    states,
    save,
    markComplete,
    isComplete,
    savePending: updateIssue.isPending,
    completePending: updateIssue.isPending,
  }

  return <IssueDraftContext.Provider value={value}>{children}</IssueDraftContext.Provider>
}

// The provider and its consumer hook must share the same context.
// eslint-disable-next-line react-refresh/only-export-components
export const useIssueDraft = () => {
  const context = useContext(IssueDraftContext)
  if (!context) throw new Error('useIssueDraft must be used within an IssueDraftProvider')
  return context
}
