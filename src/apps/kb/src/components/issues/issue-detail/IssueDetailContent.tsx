import { useEffect, useMemo } from 'react'
import { Input, cn } from '@repo/ui'
import { CalendarDays } from 'lucide-react'
import { useAuth } from '@repo/shared/auth/context'
import { useUpdateIssue } from '../../../hooks/queries/issues/issue'
import { useRecordRecentVisitOnce } from '../../../hooks/queries/usePersonal'
import type { Issue } from '../../../types'
import { formatIssueKey } from '../../../lib/issueFormatting'
import { formatShortDate } from '../../../lib/dateFormatting'
import { buildIssuePersonalMeta } from './personalMeta'
import { IssueActivityFeed } from './IssueActivityFeed'
import { IssueDetailToolbar } from './IssueDetailToolbar'
import { IssueDetailSections } from './IssueDetailSections'
import { IssueDraftProvider } from './draft'

type IssueDetailMode = 'expanded' | 'pane'

type IssueDetailContentProps = {
  issue: Issue
  organisationId: string
  mode?: IssueDetailMode
  onClose?: () => void
  onExpand?: () => void
  backHref?: string
  hideToolbar?: boolean
}

export const IssueDetailContent = (props: IssueDetailContentProps) => (
  <IssueDraftProvider issue={props.issue} organisationId={props.organisationId}>
    <IssueDetailContentBody {...props} />
  </IssueDraftProvider>
)

const IssueDetailContentBody = ({
  issue,
  organisationId,
  mode = 'expanded',
  onClose,
  onExpand,
  backHref,
  hideToolbar = false,
}: IssueDetailContentProps) => {
  const { user } = useAuth()
  const profileId = user?.id ?? null
  const recordRecentVisitOnce = useRecordRecentVisitOnce()
  const issueKey = useMemo(() => formatIssueKey(issue), [issue])

  useEffect(() => {
    if (!organisationId || !profileId) return

    recordRecentVisitOnce({
      organisationId,
      profileId,
      kind: 'issue',
      projectId: issue.project_id,
      issueId: issue.id,
      ...buildIssuePersonalMeta({
        id: issue.id,
        project_id: issue.project_id,
        title: issue.title,
        description_text: issue.description_text,
        priority: issue.priority,
      }, issueKey),
    })
  }, [
    issue.description_text,
    issue.id,
    issue.priority,
    issue.project_id,
    issue.title,
    issueKey,
    organisationId,
    profileId,
    recordRecentVisitOnce,
  ])

  return (
    <div className={cn('flex min-h-0 flex-1 flex-col bg-[var(--color-background)] text-[var(--color-foreground)]', mode === 'pane' ? 'h-full' : 'mx-auto h-full w-full max-w-[calc(100vw-4rem)] rounded-[var(--radius-md)] border border-[var(--color-border)] shadow-[var(--shadow-sm)]')}>
      {hideToolbar ? null : (
        <IssueDetailToolbar
          issue={issue}
          organisationId={organisationId}
          mode={mode}
          backHref={backHref}
          onClose={onClose}
          onExpand={onExpand}
        />
      )}
      <IssueDetailSections
        issue={issue}
        organisationId={organisationId}
        profileId={profileId}
        mode={mode}
        dueDateRow={<IssueDueDateRow issue={issue} organisationId={organisationId} />}
      />
      <IssueActivityFeed issue={issue} organisationId={organisationId} profileId={profileId} mode={mode} />
    </div>
  )
}

const IssueDueDateRow = ({ issue, organisationId }: { issue: Issue; organisationId: string }) => {
  const updateIssue = useUpdateIssue()

  return (
    <div className="grid gap-3 py-2 text-sm md:grid-cols-[8.5rem_minmax(0,1fr)]">
      <div className="font-medium text-[var(--color-muted-foreground)]">Due date</div>
      <div className="min-w-0">
        <div className="flex max-w-xs items-center gap-2">
          <CalendarDays className="h-5 w-5 text-[var(--color-muted-foreground)]" />
          <Input
            aria-label="Due date"
            type="date"
            value={issue.target_date ?? ''}
            onChange={(event) => updateIssue.mutate({ id: issue.id, organisation_id: organisationId, target_date: event.target.value || null })}
            className="h-8 border-0 bg-transparent px-0"
          />
          {issue.target_date ? <span className="text-xs text-[var(--color-muted-foreground)]">{formatShortDate(issue.target_date)}</span> : null}
        </div>
      </div>
    </div>
  )
}
