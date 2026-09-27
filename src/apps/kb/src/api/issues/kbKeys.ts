import type { IssueFilters } from '../../types'

// Moved verbatim from hooks/queries/issues/index.ts (2026-09-27). Same arrays, same
// prefixes — including the historical oddities: 'issue-views', 'issue-states',
// 'issue-labels' and 'member-profiles' live outside the 'issues' key segment, and
// states/labels key `projectId ?? 'all'`. Consumers depend on these exact shapes.
export const issueKeys = {
  all: (organisationId: string | null) => ['open-kb', 'issues', organisationId] as const,
  list: (organisationId: string | null, filters?: IssueFilters) =>
    ['open-kb', 'issues', organisationId, 'list', filters ?? {}] as const,
  views: (organisationId: string | null) =>
    ['open-kb', 'issue-views', organisationId] as const,
  detail: (organisationId: string | null, issueId: string | null) =>
    ['open-kb', 'issues', organisationId, 'detail', issueId] as const,
  activities: (organisationId: string | null, issueId: string | null) =>
    ['open-kb', 'issues', organisationId, 'activities', issueId] as const,
  comments: (organisationId: string | null, issueId: string | null) =>
    ['open-kb', 'issues', organisationId, 'comments', issueId] as const,
  attachments: (organisationId: string | null, issueId: string | null) =>
    ['open-kb', 'issues', organisationId, 'attachments', issueId] as const,
  projectAttachments: (organisationId: string | null, projectId: string | null) =>
    ['open-kb', 'issues', organisationId, 'project-attachments', projectId] as const,
  blockers: (organisationId: string | null, issueId: string | null) =>
    ['open-kb', 'issues', organisationId, 'blockers', issueId] as const,
  visibleBlockers: (organisationId: string | null, issueIds: string[]) =>
    ['open-kb', 'issues', organisationId, 'visible-blockers', issueIds] as const,
  relations: (organisationId: string | null, issueId: string | null) =>
    ['open-kb', 'issues', organisationId, 'relations', issueId] as const,
  links: (organisationId: string | null, issueId: string | null) =>
    ['open-kb', 'issues', organisationId, 'links', issueId] as const,
  subscribers: (organisationId: string | null, issueId: string | null) =>
    ['open-kb', 'issues', organisationId, 'subscribers', issueId] as const,
  votes: (organisationId: string | null, issueId: string | null) =>
    ['open-kb', 'issues', organisationId, 'votes', issueId] as const,
  reactions: (organisationId: string | null, issueId: string | null) =>
    ['open-kb', 'issues', organisationId, 'reactions', issueId] as const,
  commentReactions: (organisationId: string | null, issueId: string | null) =>
    ['open-kb', 'issues', organisationId, 'comment-reactions', issueId] as const,
  states: (organisationId: string | null, projectId?: string | null) =>
    ['open-kb', 'issue-states', organisationId, projectId ?? 'all'] as const,
  labels: (organisationId: string | null, projectId?: string | null) =>
    ['open-kb', 'issue-labels', organisationId, projectId ?? 'all'] as const,
  labelLinks: (organisationId: string | null, issueId: string | null) =>
    ['open-kb', 'issues', organisationId, 'label-links', issueId] as const,
  assignees: (organisationId: string | null, issueId: string | null) =>
    ['open-kb', 'issues', organisationId, 'assignees', issueId] as const,
  visibleAssignees: (organisationId: string | null, issueIds: string[]) =>
    ['open-kb', 'issues', organisationId, 'visible-assignees', issueIds] as const,
  projectAssignees: (organisationId: string | null, projectId: string | null) =>
    ['open-kb', 'issues', organisationId, 'project-assignees', projectId] as const,
  mentions: (organisationId: string | null, issueId: string | null) =>
    ['open-kb', 'issues', organisationId, 'mentions', issueId] as const,
  memberProfiles: (organisationId: string | null) =>
    ['open-kb', 'member-profiles', organisationId] as const,
}