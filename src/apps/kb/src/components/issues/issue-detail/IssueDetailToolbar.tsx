import { Link } from 'react-router-dom'
import { Button, cn } from '@repo/ui'
import {
  ArrowLeft,
  Check,
  Link2,
  Maximize2,
  MoreHorizontal,
  Plus,
  Share2,
  Star,
  ThumbsUp,
  X,
} from 'lucide-react'
import { useAuth } from '@repo/shared/auth/context'
import { getProjectListPath } from '../../../lib/projectRoutes'
import type { Issue } from '../../../types'
import { useAssigneesConcern } from './concerns/assigneesConcern'
import { useFavoritesConcern } from './concerns/favoritesConcern'
import { useVotesConcern } from './concerns/votesConcern'
import { IssueDetailAvatar } from './IssueDetailAvatar'
import { useIssueDraft } from './draft'

type IssueDetailMode = 'expanded' | 'pane'

export const IssueDetailToolbar = ({
  issue,
  organisationId,
  mode,
  backHref,
  onClose,
  onExpand,
}: {
  issue: Issue
  organisationId: string
  mode: IssueDetailMode
  backHref?: string
  onClose?: () => void
  onExpand?: () => void
}) => {
  const { user } = useAuth()
  const profileId = user?.id ?? null
  const draft = useIssueDraft()
  const assigneeConcern = useAssigneesConcern(issue, organisationId)
  const voteConcern = useVotesConcern(issue, organisationId, profileId)
  const favoriteConcern = useFavoritesConcern(issue, organisationId, profileId)
  const primaryAssignee = assigneeConcern.items[0]

  return (
    <div className="flex h-14 shrink-0 items-center justify-between border-b border-[var(--color-border)] bg-[var(--color-background)] px-4">
      <div className="flex min-w-0 items-center gap-2">
        {mode === 'expanded' ? (
          <Link to={backHref ?? getProjectListPath(issue.project_id)} className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-muted)] hover:text-[var(--color-foreground)]" aria-label="Back to list">
            <ArrowLeft className="h-4 w-4" />
          </Link>
        ) : null}
        <Button type="button" variant="outline" size="sm" onClick={() => void draft.markComplete()} loading={draft.completePending} disabled={draft.isComplete}>
          <Check className="h-4 w-4" />
          {draft.isComplete ? 'Complete' : 'Mark complete'}
        </Button>
      </div>

      <div className="flex shrink-0 items-center gap-2">
        <IssueDetailAvatar profile={primaryAssignee?.profile} />
        <button type="button" className="inline-flex h-7 w-7 items-center justify-center rounded-full border border-[var(--color-border)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-muted)]" aria-label="Add assignee">
          <Plus className="h-4 w-4" />
        </button>
        <Button type="button" variant="outline" size="sm">
          <Share2 className="h-4 w-4" />
          Share
        </Button>
        <span className="mx-1 h-6 w-px bg-[var(--color-border)]" />
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => void voteConcern.toggle()} loading={voteConcern.pending} disabled={!profileId} aria-label="Vote for issue">
          <ThumbsUp className="h-4 w-4" />
        </Button>
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8" onClick={() => void favoriteConcern.toggle()} loading={favoriteConcern.pending} disabled={!profileId} aria-label={favoriteConcern.currentFavorite ? 'Remove favorite' : 'Add favorite'}>
          <Star className={cn('h-4 w-4', favoriteConcern.currentFavorite ? 'fill-current text-amber-500' : '')} />
        </Button>
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="Copy issue link" onClick={() => void navigator.clipboard?.writeText(window.location.href)}>
          <Link2 className="h-4 w-4" />
        </Button>
        {mode === 'pane' && onExpand ? (
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="Expand issue" onClick={onExpand}>
            <Maximize2 className="h-4 w-4" />
          </Button>
        ) : null}
        <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="More issue actions">
          <MoreHorizontal className="h-4 w-4" />
        </Button>
        {onClose ? (
          <Button type="button" variant="ghost" size="icon" className="h-8 w-8" aria-label="Close issue detail" onClick={onClose}>
            <X className="h-4 w-4" />
          </Button>
        ) : null}
      </div>
    </div>
  )
}
