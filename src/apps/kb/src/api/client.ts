// The kb data layer's client seam. Concept modules import this, never supabaseClient.
import { db, supabase } from '../supabaseClient'

export interface KbError {
  message: string
  code?: string | null
  details?: string | null
  hint?: string | null
}

export interface KbResult<T> {
  data: T | null
  error: KbError | null
  count?: number | null
}

export type KbRow = Record<string, unknown>

export type KbTable =
  // Issue store tables
  | 'issues'
  | 'issue_comments'
  | 'issue_activities'
  | 'issue_attachments'
  | 'issue_blockers'
  | 'issue_relations'
  | 'issue_links'
  | 'issue_subscribers'
  | 'issue_mentions'
  | 'issue_votes'
  | 'issue_reactions'
  | 'comment_reactions'
  | 'issue_labels'
  | 'labels'
  | 'states'
  | 'issue_views'
  | 'issue_assignees'
  | 'notifications'
  | 'user_notification_preferences'
  | 'cycle_issues'
  | 'module_issues'
  // Concept-module tables
  | 'projects'
  | 'project_members'
  | 'project_tabs'
  | 'cycles'
  | 'modules'
  | 'estimate_points'
  | 'user_favorites'
  | 'user_recent_visits'
  | 'draft_issues'
  | 'teams'
  | 'team_members'
  | 'feature_flags'
  | 'app_permissions'
  | 'roles'
  | 'role_permissions'
  | 'api_tokens'
  | 'webhooks'
  | 'webhook_logs'
  | 'organisation_integrations'
  | 'github_repositories'
  | 'github_repository_syncs'
  | 'github_comment_syncs'
  | 'slack_project_syncs'
  | 'project_deploy_boards'
  | 'workflow_rules'
  | 'workflow_rule_actions'
  | 'intake_issues'
  // A kb-schema view: PostgREST serves views through the same from().
  | 'my_permissions'
  // Public-schema tables read by kb concept modules.
  | 'profiles'
  | 'organisation_members'

// Thenable PostgREST-shaped builder. This is the closed method set the kb data
// layer uses: select (with count/head), eq/in/is(null)/or, the filter engine's
// lt/gte/lte, order (with nulls-first), limit, single/maybeSingle, and the write
// verbs insert/update/upsert(onConflict)/delete.
export interface KbBuilder extends PromiseLike<KbResult<KbRow[]>> {
  select(columns: string, opts?: { count?: 'exact'; head?: boolean }): KbBuilder
  eq(column: string, value: unknown): KbBuilder
  in(column: string, values: readonly unknown[]): KbBuilder
  is(column: string, value: null): KbBuilder
  or(filters: string): KbBuilder
  lt(column: string, value: unknown): KbBuilder
  gte(column: string, value: unknown): KbBuilder
  lte(column: string, value: unknown): KbBuilder
  order(column: string, options?: { ascending?: boolean; nullsFirst?: boolean }): KbBuilder
  limit(count: number): KbBuilder
  single(): Promise<KbResult<KbRow>>
  maybeSingle(): Promise<KbResult<KbRow | null>>
}

export interface KbTableBuilder extends KbBuilder {
  insert(values: KbRow | KbRow[]): KbBuilder
  update(values: KbRow): KbBuilder
  upsert(values: KbRow | KbRow[], opts?: { onConflict?: string }): KbBuilder
  delete(): KbBuilder
}

export interface KbStorageBucket {
  upload(
    path: string,
    file: Blob | File,
    opts?: { upsert?: boolean; cacheControl?: string; contentType?: string },
  ): Promise<{ data: { path: string } | null; error: KbError | null }>
  remove(paths: string[]): Promise<{ data: unknown[] | null; error: KbError | null }>
  createSignedUrl(
    path: string,
    expires: number,
  ): Promise<{ data: { signedUrl: string } | null; error: KbError | null }>
}

export interface KbFunctions {
  invoke<T = unknown>(name: string, args?: { body?: unknown }): Promise<{ data: T | null; error: KbError | null }>
}

export interface KbClient {
  from(table: KbTable): KbTableBuilder
  storage: { from(bucket: string): KbStorageBucket }
  currentUser(): Promise<string | null>
  rpc<T>(fn: string, args?: Record<string, unknown>): Promise<KbResult<T>>
  functions: KbFunctions
}

// `profiles` and `organisation_members` live in the public schema: every direct read of
// those tables goes through the default-schema client (that is what the Issue store's
// profile enrichment and the organisation lookup do). Everything else is `kb` schema
// (`db`). This table routing is the adapter's only logic — getting it wrong changes wire paths.
const PUBLIC_SCHEMA_TABLES = new Set<string>(['profiles', 'organisation_members'])

export const kbClient: KbClient = {
  from: (table) =>
    (PUBLIC_SCHEMA_TABLES.has(table) ? supabase.from(table) : db.from(table)) as unknown as KbTableBuilder,
  storage: {
    from: (bucket) => supabase.storage.from(bucket) as unknown as KbStorageBucket,
  },
  currentUser: async () => {
    const { data } = await supabase.auth.getUser()
    return data.user?.id ?? null
  },
  rpc: (fn, args) => db.rpc(fn, args ?? {}) as unknown as Promise<KbResult<never>>,
  functions: {
    invoke: (name, args) => supabase.functions.invoke(name, args as never) as never,
  },
}