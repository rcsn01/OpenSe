import { useState } from 'react'
import { Button, cn } from '@repo/ui'
import { MessageSquare } from 'lucide-react'
import { useAuth } from '@repo/shared/auth/context'
import { RichTextEditor } from '../../editor'
import { useIssueActivities } from '../../../hooks/queries/issues/activities'
import { formatShortDate } from '../../../lib/dateFormatting'
import { formatProfileName } from '../../../lib/profileFormatting'
import type { Issue } from '../../../types'
import { ReactionBar } from '../IssueReactions'
import { useCommentReactionsConcern } from './concerns/reactionsConcern'
import { useCommentsConcern } from './concerns/commentsConcern'
import { IssueDetailAvatar } from './IssueDetailAvatar'

type IssueDetailMode = 'expanded' | 'pane'

export const IssueActivityFeed = ({
  issue,
  organisationId,
  profileId,
  mode,
}: {
  issue: Issue
  organisationId: string
  profileId: string | null
  mode: IssueDetailMode
}) => {
  const { user } = useAuth()
  const { data: activities = [], isLoading: activitiesLoading } = useIssueActivities(organisationId, issue.id)
  const commentsConcern = useCommentsConcern(issue, organisationId)
  const commentReactionConcern = useCommentReactionsConcern(issue, organisationId, profileId)
  const [activityTab, setActivityTab] = useState<'comments' | 'activity'>('comments')

  return (
    <div className="shrink-0 border-t border-[var(--color-border)] bg-[var(--color-muted)]/40">
      <div className={cn('mx-auto w-full px-6 py-4', mode === 'pane' ? 'max-w-none' : 'max-w-[82rem]')}>
        <div className="mb-3 flex items-center justify-between border-b border-[var(--color-border)]">
          <div className="flex items-center gap-6">
            <button type="button" onClick={() => setActivityTab('comments')} className={cn('border-b-2 px-0 pb-2 text-sm font-semibold', activityTab === 'comments' ? 'border-[var(--color-foreground)] text-[var(--color-foreground)]' : 'border-transparent text-[var(--color-muted-foreground)]')}>
              Comments
            </button>
            <button type="button" onClick={() => setActivityTab('activity')} className={cn('border-b-2 px-0 pb-2 text-sm font-semibold', activityTab === 'activity' ? 'border-[var(--color-foreground)] text-[var(--color-foreground)]' : 'border-transparent text-[var(--color-muted-foreground)]')}>
              All activity
            </button>
          </div>
          <span className="text-xs font-medium text-[var(--color-muted-foreground)]">Oldest</span>
        </div>

        {activityTab === 'comments' ? (
          <div className="space-y-3">
            {commentsConcern.commentsLoading ? <p className="text-sm text-[var(--color-muted-foreground)]">Loading comments...</p> : null}
            {!commentsConcern.commentsLoading && commentsConcern.comments.length === 0 ? <p className="text-sm text-[var(--color-muted-foreground)]">No comments yet.</p> : null}
            {commentsConcern.comments.map((item) => (
              <article key={item.id} className="space-y-2 text-sm">
                <div className="text-xs text-[var(--color-muted-foreground)]">{formatShortDate(item.created_at.slice(0, 10))}</div>
                <RichTextEditor value={item.description_json} readOnly />
                <ReactionBar
                  reactions={commentReactionConcern.forComment(item.id)}
                  currentProfileId={profileId}
                  disabled={!profileId}
                  pending={commentReactionConcern.pending}
                  onToggle={(name, existingReactionId) => void commentReactionConcern.toggle(item.id, name, existingReactionId)}
                />
              </article>
            ))}
          </div>
        ) : (
          <div className="space-y-3">
            {activitiesLoading ? <p className="text-sm text-[var(--color-muted-foreground)]">Loading activity...</p> : null}
            {!activitiesLoading && activities.length === 0 ? <p className="text-sm text-[var(--color-muted-foreground)]">No activity yet.</p> : null}
            {activities.map((activityItem) => (
              <article key={activityItem.id} className="flex items-center gap-3 text-sm">
                <IssueDetailAvatar profile={activityItem.actor_profile} />
                <span className="font-medium">{formatProfileName(activityItem.actor_profile)}</span>
                <span className="text-[var(--color-muted-foreground)]">{activityItem.title ?? activityItem.name ?? 'updated this task'}</span>
                <span className="text-xs text-[var(--color-muted-foreground)]">{formatShortDate(activityItem.created_at.slice(0, 10))}</span>
              </article>
            ))}
          </div>
        )}

        <form onSubmit={(event) => { event.preventDefault(); void commentsConcern.submit() }} className="mt-4 grid grid-cols-[2rem_minmax(0,1fr)] gap-3">
          <IssueDetailAvatar profile={user ? { full_name: null, username: null, email: user.email ?? null } : null} />
          <div className="space-y-2">
            <RichTextEditor key={commentsConcern.editorKey} placeholder="Add a comment" onChange={commentsConcern.setComment} />
            <div className="flex justify-end">
              <Button type="submit" size="sm" loading={commentsConcern.pending}>
                <MessageSquare className="h-4 w-4" />
                Add comment
              </Button>
            </div>
          </div>
        </form>
      </div>
    </div>
  )
}
