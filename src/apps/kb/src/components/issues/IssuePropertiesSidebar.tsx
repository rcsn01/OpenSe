import type { ReactNode } from 'react'
import { useAuth } from '@repo/shared/auth/context'
import { Badge, Button, Input, Select } from '@repo/ui'
import { AtSign, Bell, Download, Paperclip, Plus, ThumbsUp, Trash2, X } from 'lucide-react'
import type { EstimatePoint, Issue, IssueAttachment, OpenKbTeam } from '../../types'
import { useIssueAttachments } from '../../hooks/queries/issues/attachments'
import { useEstimatePoints } from '../../hooks/queries/usePlanning'
import { useTeams } from '../../hooks/queries/useTeams'
import { useIssueDraft } from './issue-detail/draft'
import { formatFileSize } from '../../lib/fileFormatting'
import { formatLongDate } from '../../lib/dateFormatting'
import { formatProfileName } from '../../lib/profileFormatting'
import { useCycleLinksConcern } from './issue-detail/concerns/cycleLinksConcern'
import { useModuleLinksConcern } from './issue-detail/concerns/moduleLinksConcern'
import { useAssigneesConcern } from './issue-detail/concerns/assigneesConcern'
import { useMentionsConcern } from './issue-detail/concerns/mentionsConcern'
import { useLabelsConcern } from './issue-detail/concerns/labelsConcern'
import { useSubscriptionConcern } from './issue-detail/concerns/subscriptionConcern'
import { useVotesConcern } from './issue-detail/concerns/votesConcern'
import { useAttachmentsConcern } from './issue-detail/concerns/attachmentsConcern'

type IssuePropertiesSidebarProps = {
  issue: Issue
  organisationId: string
}

type IssuePropertiesSidebarContentProps = IssuePropertiesSidebarProps & {
  attachments: IssueAttachment[]
  attachmentsLoading: boolean
  estimatePoints: EstimatePoint[]
  estimatePointId: string
  teams: OpenKbTeam[]
  teamId: string
  onEstimatePointIdChange: (value: string) => void
  onTeamIdChange: (value: string) => void
  profileId: string | null
  subscription: ReturnType<typeof useSubscriptionConcern>
  voteConcern: ReturnType<typeof useVotesConcern>
  attachmentConcern: ReturnType<typeof useAttachmentsConcern>
}

export const IssuePropertiesSidebar = ({ issue, organisationId }: IssuePropertiesSidebarProps) => {
  const { user } = useAuth()
  const profileId = user?.id ?? null
  const subscription = useSubscriptionConcern(issue, organisationId, profileId)
  const voteConcern = useVotesConcern(issue, organisationId, profileId)
  const attachmentConcern = useAttachmentsConcern(issue, organisationId)
  const draft = useIssueDraft()
  const { data: attachments = [], isLoading: attachmentsLoading } = useIssueAttachments(organisationId, issue.id)
  const { data: estimatePoints = [] } = useEstimatePoints(organisationId, issue.project_id)
  const { data: teams = [] } = useTeams(organisationId)

  return (
    <IssuePropertiesSidebarContent
      issue={issue}
      organisationId={organisationId}
      attachments={attachments}
      attachmentsLoading={attachmentsLoading}
      estimatePoints={estimatePoints}
      estimatePointId={draft.estimatePointId}
      onEstimatePointIdChange={draft.setEstimatePointId}
      teams={teams}
      teamId={draft.teamId}
      onTeamIdChange={draft.setTeamId}
      profileId={profileId}
      subscription={subscription}
      voteConcern={voteConcern}
      attachmentConcern={attachmentConcern}
    />
  )
}

const IssuePropertiesSidebarContent = ({
  issue,
  organisationId,
  attachments,
  attachmentsLoading,
  estimatePoints,
  estimatePointId,
  teams,
  teamId,
  onEstimatePointIdChange,
  onTeamIdChange,
  profileId,
  subscription,
  voteConcern,
  attachmentConcern,
}: IssuePropertiesSidebarContentProps) => (
  <aside className="space-y-5 rounded-[var(--radius-md)] border border-[var(--color-border)] bg-[var(--color-surface)] p-4 text-sm">
    <div className="grid grid-cols-2 gap-2">
      <Button
        type="button"
        variant={subscription.currentSubscriber ? 'primary' : 'outline'}
        onClick={() => void subscription.toggle()}
        loading={subscription.pending}
        disabled={!profileId}
      >
        <Bell className="h-4 w-4" />
        {subscription.currentSubscriber ? 'Watching' : 'Watch'}
      </Button>
      <Button
        type="button"
        variant={voteConcern.currentVote ? 'primary' : 'outline'}
        onClick={() => void voteConcern.toggle()}
        loading={voteConcern.pending}
        disabled={!profileId}
      >
        <ThumbsUp className="h-4 w-4" />
        {voteConcern.votes.length}
      </Button>
    </div>
    <div>
      <p className="text-xs font-medium uppercase text-[var(--color-muted-foreground)]">Project</p>
      <p className="mt-1 font-medium">{issue.project?.name ?? 'Unknown project'}</p>
    </div>
    <div className="space-y-2">
      <p className="text-xs font-medium uppercase text-[var(--color-muted-foreground)]">Team</p>
      <Select
        className="border border-[var(--color-border)] bg-[var(--color-background)]"
        value={teamId}
        onChange={(event) => onTeamIdChange(event.target.value)}
        options={[
          { value: '', label: 'No team' },
          ...teams.map((team) => ({ value: team.id, label: team.name })),
        ]}
      />
    </div>
    <div>
      <p className="text-xs font-medium uppercase text-[var(--color-muted-foreground)]">Created</p>
      <p className="mt-1">{formatLongDate(issue.created_at)}</p>
    </div>
    <div>
      <p className="text-xs font-medium uppercase text-[var(--color-muted-foreground)]">Target date</p>
      <p className="mt-1">{formatLongDate(issue.target_date)}</p>
    </div>
    <div className="space-y-2 border-t border-[var(--color-border)] pt-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium uppercase text-[var(--color-muted-foreground)]">Subscribers</p>
        <Badge variant="neutral">{subscription.subscribers.length}</Badge>
      </div>
      <div className="flex flex-wrap gap-2">
        {subscription.subscribers.length === 0 ? (
          <span className="text-xs text-[var(--color-muted-foreground)]">None</span>
        ) : subscription.subscribers.map((subscriber) => (
          <span key={subscriber.id} className="inline-flex max-w-full items-center gap-1 rounded-full bg-[var(--color-muted)] px-2 py-1 text-xs">
            <span className="truncate">{formatProfileName(subscriber.profile)}</span>
          </span>
        ))}
      </div>
    </div>
    <div className="space-y-3 border-t border-[var(--color-border)] pt-4">
      <div className="flex items-center justify-between gap-3">
        <p className="text-xs font-medium uppercase text-[var(--color-muted-foreground)]">Attachments</p>
        <Badge variant="neutral">{attachments.length}</Badge>
      </div>
      <form onSubmit={(event) => { event.preventDefault(); void attachmentConcern.uploadSelected() }} className="space-y-2">
        <Input
          key={attachmentConcern.fileInputKey}
          type="file"
          aria-label="Issue attachment"
          className="border border-[var(--color-border)] bg-[var(--color-background)] text-xs"
          onChange={attachmentConcern.handleFileChange}
        />
        <Button type="submit" variant="outline" className="w-full" disabled={!attachmentConcern.selectedFile} loading={attachmentConcern.uploadPending}>
          <Paperclip className="h-4 w-4" />
          Upload
        </Button>
      </form>
      {attachmentsLoading ? (
        <p className="text-xs text-[var(--color-muted-foreground)]">Loading attachments...</p>
      ) : attachments.length === 0 ? (
        <p className="text-xs text-[var(--color-muted-foreground)]">None</p>
      ) : (
        <div className="divide-y divide-[var(--color-border)] rounded-[var(--radius-md)] border border-[var(--color-border)]">
          {attachments.map((attachment) => (
            <div key={attachment.id} className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 p-2">
              <div className="min-w-0">
                <div className="truncate text-xs font-medium">{attachment.name ?? attachment.metadata.file_name}</div>
                <div className="mt-0.5 text-[11px] text-[var(--color-muted-foreground)]">
                  {formatFileSize(attachment.metadata.size)}
                </div>
              </div>
              <div className="flex items-center gap-1">
                {attachment.signed_url ? (
                  <a
                    className="inline-flex h-8 w-8 items-center justify-center rounded-[var(--radius-md)] text-[var(--color-muted-foreground)] hover:bg-[var(--color-muted)] hover:text-[var(--color-foreground)]"
                    href={attachment.signed_url}
                    target="_blank"
                    rel="noreferrer"
                    aria-label="Download attachment"
                  >
                    <Download className="h-4 w-4" />
                  </a>
                ) : null}
                <Button
                  type="button"
                  size="icon"
                  variant="ghost"
                  aria-label="Remove attachment"
                  onClick={() => void attachmentConcern.remove(attachment.id, attachment.metadata.storage_path)}
                  disabled={attachmentConcern.removePending}
                >
                  <Trash2 className="h-4 w-4" />
                </Button>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
    <div className="space-y-2 border-t border-[var(--color-border)] pt-4">
      <p className="text-xs font-medium uppercase text-[var(--color-muted-foreground)]">Estimate</p>
      <Select
        className="border border-[var(--color-border)] bg-[var(--color-background)]"
        value={estimatePointId}
        onChange={(event) => onEstimatePointIdChange(event.target.value)}
        options={[
          { value: '', label: 'No estimate' },
          ...estimatePoints.map((point) => ({
            value: point.id,
            label: `${point.estimate?.name ?? 'Estimate'} · ${point.name ?? point.value}`,
          })),
        ]}
      />
    </div>
    <CyclesSidebarGroup issue={issue} organisationId={organisationId} />
    <ModulesSidebarGroup issue={issue} organisationId={organisationId} />
    <AssigneesSidebarGroup issue={issue} organisationId={organisationId} />
    <MentionsSidebarGroup issue={issue} organisationId={organisationId} />
    <LabelsSidebarGroup issue={issue} organisationId={organisationId} />
  </aside>
)

const LabelsSidebarGroup = ({ issue, organisationId }: { issue: Issue; organisationId: string }) => {
  const labels = useLabelsConcern(issue, organisationId)

  return (
    <div className="space-y-2 border-t border-[var(--color-border)] pt-4">
      <p className="text-xs font-medium uppercase text-[var(--color-muted-foreground)]">Labels</p>
      <div className="flex flex-wrap gap-2">
        {labels.items.length === 0 ? (
          <span className="text-xs text-[var(--color-muted-foreground)]">None</span>
        ) : labels.items.map((link) => (
          <span key={link.id} className="inline-flex max-w-full items-center gap-1 rounded-full px-2 py-1 text-xs" style={{ backgroundColor: `${link.label?.color ?? '#64748b'}22` }}>
            <span className="h-2 w-2 rounded-full" style={{ backgroundColor: link.label?.color ?? '#64748b' }} />
            <span className="truncate">{link.label?.name ?? 'Unknown label'}</span>
            <button type="button" aria-label="Remove label" onClick={() => void labels.removeItem(link.id)}>
              <X className="h-3 w-3" />
            </button>
          </span>
        ))}
      </div>
      <div className="flex gap-2">
        <Select
          className="border border-[var(--color-border)] bg-[var(--color-background)]"
          value={labels.selectedId}
          onChange={(event) => labels.setSelectedId(event.target.value)}
          placeholder={labels.available.length === 0 ? 'No labels' : 'Add label'}
          options={labels.labeledOptions}
        />
        <Button type="button" size="icon" variant="outline" aria-label="Add label" onClick={() => void labels.addSelected()} disabled={!labels.selectedId}>
          <Plus className="h-4 w-4" />
        </Button>
      </div>
      <form onSubmit={(event) => { event.preventDefault(); void labels.createAndLink() }} className="grid grid-cols-[2rem_minmax(0,1fr)_2.25rem] gap-2">
        <Input
          aria-label="Label color"
          type="color"
          value={labels.newLabelColor}
          onChange={(event) => labels.setNewLabelColor(event.target.value)}
          className="h-9 p-1"
        />
        <Input
          aria-label="New label name"
          value={labels.newLabelName}
          onChange={(event) => labels.setNewLabelName(event.target.value)}
          placeholder="New label"
        />
        <Button type="submit" size="icon" variant="outline" aria-label="Create label" loading={labels.createPending || labels.addPending}>
          <Plus className="h-4 w-4" />
        </Button>
      </form>
    </div>
  )
}

const CyclesSidebarGroup = ({ issue, organisationId }: { issue: Issue; organisationId: string }) => {
  const cycles = useCycleLinksConcern(issue, organisationId)

  return (
    <SidebarLinkGroup
      title="Cycles"
      emptyLabel="None"
      selectedId={cycles.selectedId}
      addLabel={cycles.available.length === 0 ? 'No cycles' : 'Add cycle'}
      items={cycles.labeledItems}
      options={cycles.labeledOptions}
      onSelectedIdChange={cycles.setSelectedId}
      onAdd={cycles.addSelected}
      onRemove={cycles.removeItem}
    />
  )
}

const ModulesSidebarGroup = ({ issue, organisationId }: { issue: Issue; organisationId: string }) => {
  const modules = useModuleLinksConcern(issue, organisationId)

  return (
    <SidebarLinkGroup
      title="Modules"
      emptyLabel="None"
      selectedId={modules.selectedId}
      addLabel={modules.available.length === 0 ? 'No modules' : 'Add module'}
      items={modules.labeledItems}
      options={modules.labeledOptions}
      onSelectedIdChange={modules.setSelectedId}
      onAdd={modules.addSelected}
      onRemove={modules.removeItem}
    />
  )
}

const AssigneesSidebarGroup = ({ issue, organisationId }: { issue: Issue; organisationId: string }) => {
  const assignees = useAssigneesConcern(issue, organisationId)

  return (
    <SidebarLinkGroup
      title="Assignees"
      emptyLabel="None"
      selectedId={assignees.selectedId}
      addLabel={assignees.available.length === 0 ? 'No members' : 'Add assignee'}
      items={assignees.labeledItems}
      options={assignees.labeledOptions}
      onSelectedIdChange={assignees.setSelectedId}
      onAdd={assignees.addSelected}
      onRemove={assignees.removeItem}
    />
  )
}

const MentionsSidebarGroup = ({ issue, organisationId }: { issue: Issue; organisationId: string }) => {
  const mentions = useMentionsConcern(issue, organisationId)

  return (
    <SidebarLinkGroup
      title="Mentions"
      emptyLabel="None"
      selectedId={mentions.selectedId}
      addLabel={mentions.available.length === 0 ? 'No members' : 'Mention teammate'}
      icon={<AtSign className="h-3 w-3" />}
      items={mentions.labeledItems}
      options={mentions.labeledOptions}
      onSelectedIdChange={mentions.setSelectedId}
      onAdd={mentions.addSelected}
      onRemove={mentions.removeItem}
    />
  )
}

const SidebarLinkGroup = ({
  title,
  emptyLabel,
  selectedId,
  addLabel,
  icon,
  items,
  options,
  onSelectedIdChange,
  onAdd,
  onRemove,
}: {
  title: string
  emptyLabel: string
  selectedId: string
  addLabel: string
  icon?: ReactNode
  items: Array<{ id: string; label: string }>
  options: Array<{ value: string; label: string }>
  onSelectedIdChange: (value: string) => void
  onAdd: () => void
  onRemove: (id: string) => void
}) => (
  <div className="space-y-2 border-t border-[var(--color-border)] pt-4">
    <p className="text-xs font-medium uppercase text-[var(--color-muted-foreground)]">{title}</p>
    <div className="flex flex-wrap gap-2">
      {items.length === 0 ? (
        <span className="text-xs text-[var(--color-muted-foreground)]">{emptyLabel}</span>
      ) : items.map((item) => (
        <span key={item.id} className="inline-flex max-w-full items-center gap-1 rounded-full bg-[var(--color-muted)] px-2 py-1 text-xs">
          {icon}
          <span className="truncate">{item.label}</span>
          <button type="button" aria-label={`Remove ${title.toLowerCase()}`} onClick={() => onRemove(item.id)}>
            <X className="h-3 w-3" />
          </button>
        </span>
      ))}
    </div>
    <div className="flex gap-2">
      <Select
        className="border border-[var(--color-border)] bg-[var(--color-background)]"
        value={selectedId}
        onChange={(event) => onSelectedIdChange(event.target.value)}
        placeholder={addLabel}
        options={options}
      />
      <Button type="button" size="icon" variant="outline" aria-label={addLabel} onClick={onAdd} disabled={!selectedId}>
        <Plus className="h-4 w-4" />
      </Button>
    </div>
  </div>
)
