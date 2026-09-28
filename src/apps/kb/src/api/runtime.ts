// Shared policies of the kb data layer — plus the Issue store's enrichment and
// journaling helpers. Concept modules import these policies instead of
// restating them per function.
import type { Issue, IssueAttachment, OpenKbProfile } from '../types'
import type { KbBuilder, KbClient, KbResult, KbRow, KbTable } from './client'

export const OPEN_KB_ASSETS_BUCKET = 'open-kb-assets'

// One select string per shared table (plan Q6). These two live here because the
// runtime itself needs them (issue enrichment + activity journaling); their concepts
// import them from here rather than keeping a second copy.
export const ISSUE_SELECT = `
  id,
  organisation_id,
  project_id,
  team_id,
  sequence_id,
  title,
  description_json,
  description_html,
  description_text,
  priority,
  state_id,
  estimate_point_id,
  parent_issue_id,
  start_date,
  target_date,
  completed_at,
  archived_at,
  created_by,
  updated_by,
  created_at,
  updated_at,
  deleted_at,
  project:projects(id, name, identifier),
  team:teams!issues_team_id_fkey(id, name, slug, status, metadata),
  state:states(id, organisation_id, project_id, name, group_key, color, sort_order, is_default)
`

export const ISSUE_ACTIVITY_SELECT = `
  id,
  organisation_id,
  project_id,
  issue_id,
  actor_profile_id,
  created_by,
  name,
  title,
  description_text,
  status,
  payload,
  created_at,
  updated_at,
  deleted_at
`

export const scoped = (query: KbBuilder, organisationId: string): KbBuilder =>
  query.eq('organisation_id', organisationId)

export const liveRows = (query: KbBuilder): KbBuilder => query.is('deleted_at', null)

export const unwrap = async <T>(promise: PromiseLike<KbResult<T>>): Promise<NonNullable<T>> => {
  const { data, error } = await promise
  if (error) throw error
  return data as NonNullable<T>
}

// Embedded to-one unwrap (`label:labels(...)` rows arrive as object or array).
// The one shared copy — organisations.ts keeps its own until it migrates.
export const normalizeSingle = <T,>(value: T | T[] | null | undefined): T | null => {
  if (!value) return null
  return Array.isArray(value) ? (value[0] ?? null) : value
}

const toIssue = (row: KbRow): Issue => row as unknown as Issue

// The soft-delete payload policy: which status value each table writes alongside
// deleted_at. Byte-identical to what each table's writer produced before it migrated
// — the differences are declared data, not drift. A table absent from this map
// cannot be soft-deleted through this policy; add it consciously.
const SOFT_DELETE_STATUS: Partial<Record<KbTable, string | null>> = {
  // Issue store soft-delete call sites (payloads pinned by the concept tests)
  issue_blockers: 'deleted', issue_subscribers: 'deleted', issue_mentions: 'deleted',
  issue_attachments: 'deleted', issue_votes: 'deleted', issue_links: 'deleted',
  issue_relations: 'deleted', issue_reactions: 'deleted', comment_reactions: 'deleted',
  issue_labels: null, issue_assignees: null,
  // Sibling concepts (payloads preserved from the migrated modules)
  user_favorites: 'deleted', draft_issues: 'deleted',
  webhooks: 'disabled', github_repositories: 'disabled', slack_project_syncs: 'disabled',
  // deleted_at-only tables are declared with null:
  cycle_issues: null, module_issues: null, project_members: null, project_tabs: null,
  teams: null, team_members: null, project_deploy_boards: null,
}

// Soft delete. The map above owns the payload; the caller owns the match. This
// id-scoped helper fits the call sites that match organisation_id + id; writers
// with a different match keep their explicit update and consult the same map.
export const softDelete = async (
  client: KbClient,
  table: KbTable,
  organisationId: string,
  id: string,
  opts?: { statusOverride?: string },
): Promise<void> => {
  const status = opts?.statusOverride ?? SOFT_DELETE_STATUS[table]
  if (status === undefined) {
    throw new Error(`kb runtime: no soft-delete policy declared for table "${table}"`)
  }
  const deletedAt = new Date().toISOString()
  const payload: KbRow = status === null ? { deleted_at: deletedAt } : { deleted_at: deletedAt, status }

  const { error } = await client.from(table).update(payload).eq('organisation_id', organisationId).eq('id', id)
  if (error) throw error
}

export interface JournalIssueActivityInput {
  organisationId: string
  projectId: string
  issueId: string
  event: string
  title: string
  description?: string | null
  entity?: string
  entityId?: string | null
  previous?: unknown
  current?: unknown
}

// Activity insert → subscriber read → preference mute → bulk notification insert.
export const journalIssueActivity = async (
  client: KbClient,
  input: JournalIssueActivityInput,
): Promise<void> => {
  const { data, error } = await client
    .from('issue_activities')
    .insert({
      organisation_id: input.organisationId,
      project_id: input.projectId,
      issue_id: input.issueId,
      name: input.event,
      title: input.title,
      description_text: input.description ?? null,
      status: 'active',
      payload: {
        event: input.event,
        entity: input.entity,
        entity_id: input.entityId ?? null,
        previous: input.previous,
        current: input.current,
      },
    })
    .select(ISSUE_ACTIVITY_SELECT)
    .single()

  if (error) throw error

  const activity = data as unknown as { id: string }
  const viewerId = await client.currentUser()
  const { data: subscribers } = await client
    .from('issue_subscribers')
    .select('profile_id')
    .eq('organisation_id', input.organisationId)
    .eq('issue_id', input.issueId)
    .is('deleted_at', null)

  const recipientIds = Array.from(
    new Set(
      ((subscribers ?? []) as Array<{ profile_id: string | null }>)
        .map((subscriber) => subscriber.profile_id)
        .filter((profileId): profileId is string => Boolean(profileId && profileId !== viewerId)),
    ),
  )

  if (recipientIds.length > 0) {
    const { data: preferences } = await client
      .from('user_notification_preferences')
      .select('profile_id, status, payload')
      .eq('organisation_id', input.organisationId)
      .in('profile_id', recipientIds)
      .is('deleted_at', null)

    const mutedRecipientIds = new Set(
      ((preferences ?? []) as Array<{
        profile_id: string | null
        status: string | null
        payload: { issue_notifications_enabled?: boolean } | null
      }>)
        .filter((preference) =>
          preference.status === 'muted' || preference.payload?.issue_notifications_enabled === false,
        )
        .map((preference) => preference.profile_id)
        .filter((profileId): profileId is string => Boolean(profileId)),
    )

    const enabledRecipientIds = recipientIds.filter((profileId) => !mutedRecipientIds.has(profileId))

    if (enabledRecipientIds.length === 0) return

    await client
      .from('notifications')
      .insert(enabledRecipientIds.map((profileId) => ({
        organisation_id: input.organisationId,
        project_id: input.projectId,
        issue_id: input.issueId,
        profile_id: profileId,
        actor_profile_id: viewerId,
        name: input.event,
        title: input.title,
        description_text: input.description ?? null,
        status: 'unread',
        payload: {
          issue_id: input.issueId,
          project_id: input.projectId,
          activity_id: activity.id,
          event: input.event,
          entity: input.entity,
          entity_id: input.entityId ?? null,
        },
      })))
  }
}

// safeLogIssueActivity semantics, preserved: journaling can never fail a mutation.
export const fireAndForget = (task: Promise<unknown>): Promise<void> => {
  void task.catch(() => {
    // Activity is an audit supplement; the primary mutation already succeeded.
  })
  return Promise.resolve()
}

export const signedAttachmentUrls = async (
  client: KbClient,
  attachments: IssueAttachment[],
): Promise<IssueAttachment[]> => {
  if (attachments.length === 0) return attachments

  const signed = await Promise.all(
    attachments.map(async (attachment) => {
      const storagePath = attachment.metadata?.storage_path
      if (!storagePath) return { ...attachment, signed_url: null }

      const { data, error } = await client.storage
        .from(OPEN_KB_ASSETS_BUCKET)
        .createSignedUrl(storagePath, 60 * 60)

      if (error) return { ...attachment, signed_url: null }
      return { ...attachment, signed_url: data?.signedUrl }
    }),
  )

  return signed
}

export const issuesById = async (
  client: KbClient,
  organisationId: string,
  issueIds: Array<string | null | undefined>,
): Promise<Map<string, Issue>> => {
  const ids = Array.from(new Set(issueIds.filter((id): id is string => Boolean(id))))
  if (ids.length === 0) return new Map()

  const rows = await unwrap(
    liveRows(scoped(client.from('issues').select(ISSUE_SELECT), organisationId)).in('id', ids),
  )

  const issues = (rows ?? []).map(toIssue)
  return new Map(issues.map((issue) => [issue.id, issue]))
}

export const profilesById = async (
  client: KbClient,
  profileIds: Array<string | null | undefined>,
): Promise<Map<string, OpenKbProfile>> => {
  const ids = Array.from(new Set(profileIds.filter((id): id is string => Boolean(id))))
  if (ids.length === 0) return new Map()

  const rows = await unwrap(client.from('profiles').select('id, email, full_name, username, avatar_url').in('id', ids))

  return new Map((rows ?? []).map((profile) => [profile.id as string, profile as unknown as OpenKbProfile]))
}

export interface NotifyMentionedProfileInput {
  organisationId: string
  projectId: string
  issueId: string
  profileId: string
  title: string
  description?: string | null
}

// safeNotifyMentionedProfile semantics: self-mention and muted profiles are skipped,
// and a failure here must not roll back the mention mutation.
export const notifyMentionedProfile = async (
  client: KbClient,
  input: NotifyMentionedProfileInput,
): Promise<void> => {
  try {
    const viewerId = await client.currentUser()
    if (input.profileId === viewerId) return

    const { data: preference } = await client
      .from('user_notification_preferences')
      .select('status, payload')
      .eq('organisation_id', input.organisationId)
      .eq('profile_id', input.profileId)
      .is('deleted_at', null)
      .maybeSingle()

    const muted = preference?.status === 'muted'
      || (preference?.payload as { issue_notifications_enabled?: boolean } | null)?.issue_notifications_enabled === false
    if (muted) return

    await client
      .from('notifications')
      .insert({
        organisation_id: input.organisationId,
        project_id: input.projectId,
        issue_id: input.issueId,
        profile_id: input.profileId,
        actor_profile_id: viewerId,
        name: 'mention.added',
        title: input.title,
        description_text: input.description ?? null,
        status: 'unread',
        payload: {
          issue_id: input.issueId,
          project_id: input.projectId,
          event: 'mention.added',
          entity: 'issue_mention',
        },
      })
  } catch {
    // Mention notifications should not roll back the mention mutation.
  }
}