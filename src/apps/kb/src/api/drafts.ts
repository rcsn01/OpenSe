// Draft issues (table draft_issues) — per-profile issue drafts; publishing composes
// the Issue concept and flips the draft to 'published' (plan §3.7 recipe).
import type { KbClient } from './client'
import { liveRows, scoped, softDelete, unwrap } from './runtime'
import { createIssueModule } from './issues/concepts/issue'
import { issueKeys } from './issues/kbKeys'
import { projectKeys } from './projects/kbKeys'
import { draftKeys } from './drafts/kbKeys'
import type { DraftIssue, DraftIssueInput, DraftIssueUpdateInput, Issue } from '../types'

const DRAFT_ISSUE_SELECT = `
  id,
  organisation_id,
  project_id,
  profile_id,
  title,
  description_json,
  description_html,
  description_text,
  status,
  payload,
  created_by,
  created_at,
  updated_at,
  deleted_at,
  project:projects(id, name, identifier)
`

const toDraftPayload = (input: { payload?: DraftIssueInput['payload'] }) => ({
  priority: input.payload?.priority ?? 'none',
  state_id: input.payload?.state_id ?? null,
  team_id: input.payload?.team_id ?? null,
  estimate_point_id: input.payload?.estimate_point_id ?? null,
  start_date: input.payload?.start_date ?? null,
  target_date: input.payload?.target_date ?? null,
})

export const createDraftsModule = (client: KbClient) => {
  const issueModule = createIssueModule(client)

  const fetch = {
    list: async ({
      organisationId,
      profileId,
    }: {
      organisationId: string
      profileId: string
    }): Promise<DraftIssue[]> => {
      const rows = await unwrap(
        liveRows(
          scoped(client.from('draft_issues').select(DRAFT_ISSUE_SELECT), organisationId).eq('profile_id', profileId),
        )
          .order('updated_at', { ascending: false, nullsFirst: false })
          .order('created_at', { ascending: false }),
      )
      return (rows ?? []) as unknown as DraftIssue[]
    },
    byId: async ({
      organisationId,
      draftId,
    }: {
      organisationId: string
      draftId: string
    }): Promise<DraftIssue> => {
      const row = await unwrap(
        liveRows(
          scoped(client.from('draft_issues').select(DRAFT_ISSUE_SELECT), organisationId).eq('id', draftId),
        ).single(),
      )
      return row as unknown as DraftIssue
    },
  }

  const mutations = {
    create: async (input: DraftIssueInput): Promise<DraftIssue> => {
      const row = await unwrap(
        client
          .from('draft_issues')
          .insert({
            organisation_id: input.organisation_id,
            project_id: input.project_id,
            profile_id: input.profile_id,
            title: input.title.trim(),
            description_json: input.description_json ?? undefined,
            description_html: input.description_html?.trim() || null,
            description_text: input.description_text?.trim() || null,
            status: 'draft',
            payload: toDraftPayload(input),
          })
          .select(DRAFT_ISSUE_SELECT)
          .single(),
      )
      return row as unknown as DraftIssue
    },
    update: async ({ id, organisation_id, ...input }: DraftIssueUpdateInput): Promise<DraftIssue> => {
      const row = await unwrap(
        client
          .from('draft_issues')
          .update({
            project_id: input.project_id,
            title: input.title?.trim(),
            description_json: input.description_json ?? undefined,
            description_html: input.description_html?.trim() || input.description_html,
            description_text: input.description_text?.trim() || input.description_text,
            payload: toDraftPayload(input),
            status: 'draft',
          })
          .eq('organisation_id', organisation_id)
          .eq('id', id)
          .select(DRAFT_ISSUE_SELECT)
          .single(),
      )
      return row as unknown as DraftIssue
    },
    delete: ({
      organisationId,
      draftId,
      status = 'deleted',
    }: {
      organisationId: string
      draftId: string
      status?: 'deleted' | 'published'
    }) => softDelete(client, 'draft_issues', organisationId, draftId, { statusOverride: status }),
    publish: async ({
      organisationId,
      draftId,
    }: {
      organisationId: string
      draftId: string
    }): Promise<Issue> => {
      const draft = await fetch.byId({ organisationId, draftId })
      const issue = await issueModule.mutations.create({
        organisation_id: draft.organisation_id,
        project_id: draft.project_id,
        title: draft.title ?? 'Untitled draft',
        description_json: draft.description_json,
        description_html: draft.description_html,
        description_text: draft.description_text,
        priority: draft.payload.priority ?? 'none',
        state_id: draft.payload.state_id ?? null,
        team_id: draft.payload.team_id ?? null,
        estimate_point_id: draft.payload.estimate_point_id ?? null,
        start_date: draft.payload.start_date ?? null,
        target_date: draft.payload.target_date ?? null,
      })
      await mutations.delete({ organisationId, draftId, status: 'published' })

      return issue
    },
  }

  const invalidates = {
    create: (input: DraftIssueInput) => [draftKeys.list(input.organisation_id, input.profile_id)],
    update: (_input: DraftIssueUpdateInput, draft: DraftIssue) => [draftKeys.all(draft.organisation_id)],
    delete: (input: { organisationId: string; draftId: string; status?: 'deleted' | 'published' }) => [
      draftKeys.all(input.organisationId),
    ],
    publish: (input: { organisationId: string; draftId: string }) => [
      draftKeys.all(input.organisationId),
      issueKeys.all(input.organisationId),
      projectKeys.summary(input.organisationId),
    ],
  }

  return { fetch, mutations, invalidates }
}