import { QueryClient, QueryClientProvider } from '@tanstack/react-query'
import { renderHook } from '@testing-library/react'
import type { ReactNode } from 'react'
import { vi } from 'vitest'
import type {
  Cycle,
  CycleIssueLink,
  EstimatePoint,
  Issue,
  IssueActivity,
  IssueAssignee,
  IssueAttachment,
  IssueBlocker,
  IssueComment,
  IssueExternalLink,
  IssueLabel,
  IssueLabelLink,
  IssueMention,
  IssueReaction,
  IssueRelation,
  IssueState,
  IssueSubscriber,
  IssueVote,
  ModuleIssueLink,
  OpenKbPersonalItem,
  OpenKbProfile,
  OpenKbTeam,
  OrganisationMemberProfile,
  ProjectModule,
} from '../../../../types'

/**
 * The shared concern-test seam (plan Q11): a QueryClient wrapper for
 * `renderHook`, stub factories shaped like the per-concept hook files'
 * query/mutation returns, and fixture builders for the row types the concerns
 * consume. Each concern test file mocks only the per-concept hook files its
 * concern imports (never the barrel, Q15) and asserts through the concern's
 * interface.
 */

export const ORG = 'org-1'
export const PROJECT = 'project-1'
export const NOW = '2026-06-01T00:00:00.000Z'

export const createIssueDetailQueryClient = () =>
  new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } })

export const issueDetailWrapper = (client = createIssueDetailQueryClient()) => {
  const wrapper = ({ children }: { children: ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  )
  return { client, wrapper }
}

export const renderIssueDetailHook = <T,>(callback: () => T) =>
  renderHook(callback, issueDetailWrapper())

/** Stub shape for a per-concept query hook: `{ data }`. */
export const stubQueryHook = <T,>(data: T): { data: T | undefined } => ({ data })

/** Stub shape for a per-concept mutation hook: `{ mutateAsync, isPending }`. */
export const stubMutationHook = <TInput, TOutput = unknown>(
  mutateAsync: (input: TInput) => Promise<TOutput>,
): { mutateAsync: (input: TInput) => Promise<TOutput>; isPending: boolean } => ({ mutateAsync, isPending: false })

/** A resolving mutation stub: `const add = okMutation(); useAddMock.mockReturnValue(add)` */
export const okMutation = () => stubMutationHook(vi.fn().mockResolvedValue({ id: 'created' }))

/** A rejecting mutation stub carrying today's wire error shape. */
export const failingMutation = (message = 'Supabase says no') =>
  stubMutationHook(vi.fn().mockRejectedValue(new Error(message)))

/* ------------------------------- fixtures ------------------------------- */

export const makeProfile = (id: string, overrides: Partial<OpenKbProfile> = {}): OpenKbProfile => ({
  id,
  email: `${id}@example.com`,
  full_name: id,
  username: id,
  avatar_url: null,
  ...overrides,
})

export const makeIssue = (overrides: Partial<Issue> = {}): Issue => ({
  id: 'issue-1',
  organisation_id: ORG,
  project_id: PROJECT,
  team_id: null,
  sequence_id: 1,
  title: 'Issue 1',
  description_json: { type: 'doc' },
  description_html: null,
  description_text: null,
  priority: 'medium',
  state_id: null,
  estimate_point_id: null,
  parent_issue_id: null,
  start_date: null,
  target_date: null,
  completed_at: null,
  archived_at: null,
  created_by: null,
  updated_by: null,
  created_at: NOW,
  updated_at: null,
  deleted_at: null,
  project: { id: PROJECT, name: 'Project 1', identifier: 'KB' },
  ...overrides,
})

export const makeState = (id: string, groupKey = 'started', overrides: Partial<IssueState> = {}): IssueState => ({
  id,
  organisation_id: ORG,
  project_id: PROJECT,
  name: id,
  group_key: groupKey,
  color: '#64748b',
  sort_order: 1,
  is_default: false,
  ...overrides,
})

export const makeMember = (profileId: string): OrganisationMemberProfile => ({
  profile_id: profileId,
  role: 'member',
  profile: makeProfile(profileId),
})

export const makeAssignee = (id: string, profileId: string): IssueAssignee => ({
  id,
  organisation_id: ORG,
  project_id: PROJECT,
  issue_id: 'issue-1',
  profile_id: profileId,
  profile: makeProfile(profileId),
})

export const makeMention = (id: string, profileId: string): IssueMention => ({
  id,
  organisation_id: ORG,
  project_id: PROJECT,
  issue_id: 'issue-1',
  profile_id: profileId,
  created_by: null,
  created_at: NOW,
  updated_at: null,
  deleted_at: null,
  profile: makeProfile(profileId),
})

export const makeLabel = (id: string): IssueLabel => ({
  id,
  organisation_id: ORG,
  project_id: PROJECT,
  name: `Label ${id}`,
  color: '#64748b',
  parent_id: null,
})

export const makeLabelLink = (id: string, labelId: string, label: IssueLabel): IssueLabelLink => ({
  id,
  organisation_id: ORG,
  project_id: PROJECT,
  issue_id: 'issue-1',
  label_id: labelId,
  label,
})

export const makeCycle = (id: string): Cycle => ({
  id,
  organisation_id: ORG,
  project_id: PROJECT,
  name: `Cycle ${id}`,
  description_text: null,
  starts_at: null,
  ends_at: null,
  status: 'active',
  created_by: null,
  updated_by: null,
  created_at: NOW,
  updated_at: null,
  deleted_at: null,
})

export const makeCycleLink = (id: string, cycleId: string, cycle: Cycle): CycleIssueLink => ({
  id,
  organisation_id: ORG,
  project_id: PROJECT,
  issue_id: 'issue-1',
  cycle_id: cycleId,
  cycle,
})

export const makeModule = (id: string): ProjectModule => ({
  id,
  organisation_id: ORG,
  project_id: PROJECT,
  name: `Module ${id}`,
  description_text: null,
  lead_profile_id: null,
  status: 'planned',
  created_by: null,
  updated_by: null,
  created_at: NOW,
  updated_at: null,
  deleted_at: null,
})

export const makeModuleLink = (id: string, moduleId: string, projectModule: ProjectModule): ModuleIssueLink => ({
  id,
  organisation_id: ORG,
  project_id: PROJECT,
  issue_id: 'issue-1',
  module_id: moduleId,
  module: projectModule,
})

export const makeBlocker = (id: string, blockerIssueId: string, blockerIssue: Issue): IssueBlocker => ({
  id,
  organisation_id: ORG,
  project_id: PROJECT,
  issue_id: 'issue-1',
  blocker_issue_id: blockerIssueId,
  created_by: null,
  created_at: NOW,
  updated_at: null,
  deleted_at: null,
  blocker_issue: blockerIssue,
})

export const makeRelation = (id: string, relatedIssueId: string, relationType: IssueRelation['relation_type'], relatedIssue: Issue): IssueRelation => ({
  id,
  organisation_id: ORG,
  project_id: PROJECT,
  issue_id: 'issue-1',
  related_issue_id: relatedIssueId,
  relation_type: relationType,
  created_by: null,
  created_at: NOW,
  updated_at: null,
  deleted_at: null,
  related_issue: relatedIssue,
})

export const makeExternalLink = (id: string, overrides: Partial<IssueExternalLink> = {}): IssueExternalLink => ({
  id,
  organisation_id: ORG,
  project_id: PROJECT,
  issue_id: 'issue-1',
  title: `Link ${id}`,
  url: `https://example.com/${id}`,
  link_type: 'external',
  description_text: null,
  status: null,
  created_by: null,
  created_at: NOW,
  updated_at: null,
  deleted_at: null,
  ...overrides,
})

export const makeSubscriber = (id: string, profileId: string): IssueSubscriber => ({
  id,
  organisation_id: ORG,
  project_id: PROJECT,
  issue_id: 'issue-1',
  profile_id: profileId,
  created_by: null,
  created_at: NOW,
  updated_at: null,
  deleted_at: null,
  profile: makeProfile(profileId),
})

export const makeVote = (id: string, profileId: string): IssueVote => ({
  id,
  organisation_id: ORG,
  project_id: PROJECT,
  issue_id: 'issue-1',
  profile_id: profileId,
  created_by: null,
  created_at: NOW,
  updated_at: null,
  deleted_at: null,
})

export const makeFavorite = (id: string, overrides: Partial<OpenKbPersonalItem> = {}): OpenKbPersonalItem => ({
  id,
  organisation_id: ORG,
  project_id: PROJECT,
  issue_id: 'issue-1',
  profile_id: 'profile-1',
  name: 'issue',
  title: 'Issue 1',
  description_text: null,
  status: null,
  payload: {},
  created_by: null,
  created_at: NOW,
  updated_at: null,
  deleted_at: null,
  ...overrides,
})

export const makeReaction = (id: string, profileId: string, name: string): IssueReaction => ({
  id,
  organisation_id: ORG,
  project_id: PROJECT,
  issue_id: 'issue-1',
  profile_id: profileId,
  name,
  created_by: null,
  created_at: NOW,
  updated_at: null,
  deleted_at: null,
})

export const makeCommentReaction = (id: string, profileId: string, name: string, commentId: string) => ({
  ...makeReaction(id, profileId, name),
  comment_id: commentId,
})

export const makeComment = (id: string): IssueComment => ({
  id,
  organisation_id: ORG,
  project_id: PROJECT,
  issue_id: 'issue-1',
  profile_id: 'profile-1',
  actor_profile_id: 'profile-1',
  description_json: { type: 'doc' },
  description_html: '<p>Comment</p>',
  description_text: 'Comment',
  created_by: null,
  created_at: NOW,
  updated_at: null,
})

export const makeActivity = (id: string, overrides: Partial<IssueActivity> = {}): IssueActivity => ({
  id,
  organisation_id: ORG,
  project_id: PROJECT,
  issue_id: 'issue-1',
  actor_profile_id: 'profile-1',
  created_by: null,
  name: null,
  title: 'updated this task',
  description_text: null,
  status: null,
  payload: {},
  created_at: NOW,
  updated_at: null,
  deleted_at: null,
  actor_profile: makeProfile('profile-1'),
  ...overrides,
})

export const makeAttachment = (id: string, overrides: Partial<IssueAttachment> = {}): IssueAttachment => ({
  id,
  organisation_id: ORG,
  project_id: PROJECT,
  issue_id: 'issue-1',
  name: `file-${id}.txt`,
  title: null,
  description_text: null,
  status: null,
  metadata: {
    storage_path: `issues/file-${id}.txt`,
    bucket: 'issue-attachments',
    file_name: `file-${id}.txt`,
    mime_type: 'text/plain',
    size: 2048,
  },
  created_by: null,
  created_at: NOW,
  updated_at: null,
  deleted_at: null,
  signed_url: null,
  ...overrides,
})

export const makeEstimatePoint = (id: string): EstimatePoint => ({
  id,
  organisation_id: ORG,
  project_id: PROJECT,
  estimate_id: null,
  name: 'M',
  value: 3,
  sort_order: 1,
  created_at: NOW,
  updated_at: null,
  deleted_at: null,
})

export const makeTeam = (id: string): OpenKbTeam => ({
  id,
  organisation_id: ORG,
  name: `Team ${id}`,
  slug: `team-${id}`,
  description_text: null,
  status: null,
  metadata: {},
  created_by: null,
  created_at: NOW,
  updated_at: null,
  deleted_at: null,
})