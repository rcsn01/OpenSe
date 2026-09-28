// The Issue concept: detail fetch, filtered list, create and update with journaling
// (plan §4: issue concept). Owns the filter engine (join-filter intersection + target-date
// windows + search); the wire shapes are preserved verbatim from api/issues/index.ts.
// The `invalidates` metadata declares which query keys a successful write makes stale —
// pure key selection, executed by the hooks (issue write refresh policy).
import type { Issue, IssueFilters, IssueInput, IssueUpdateInput } from '../../../types'
import type { KbBuilder, KbClient, KbRow, KbTable } from '../../client'
import { issueKeys } from '../kbKeys'
import { projectKeys } from '../../projects/kbKeys'
import { ISSUE_SELECT, fireAndForget, journalIssueActivity, liveRows, scoped, unwrap } from '../../runtime'

const intersectIssueIds = (current: Set<string> | null, nextIds: string[]) => {
  const next = new Set(nextIds)
  if (!current) return next

  return new Set(Array.from(current).filter((id) => next.has(id)))
}

const fetchFilteredIssueIds = async (
  client: KbClient,
  {
    organisationId,
    table,
    column,
    value,
  }: {
    organisationId: string
    table: Extract<KbTable, 'issue_assignees' | 'issue_labels' | 'cycle_issues' | 'module_issues'>
    column: 'profile_id' | 'label_id' | 'cycle_id' | 'module_id'
    value: string
  },
) => {
  const rows = await unwrap(
    liveRows(scoped(client.from(table).select('issue_id'), organisationId)).eq(column, value),
  )
  return Array.from(
    new Set((rows ?? []).map((row) => row.issue_id).filter((id): id is string => Boolean(id))),
  )
}

const toIssue = (row: KbRow): Issue => row as unknown as Issue

export const createIssueModule = (client: KbClient) => {
  const keys = {
    byId: issueKeys.detail,
  }

  const fetch = {
    byId: async (organisationId: string, issueId: string): Promise<Issue> => {
      const row = await unwrap(
        liveRows(
          scoped(client.from('issues').select(ISSUE_SELECT), organisationId).eq('id', issueId),
        ).single(),
      )
      return toIssue(row)
    },

    list: async (organisationId: string, filters?: IssueFilters): Promise<Issue[]> => {
      let filteredIssueIds: Set<string> | null = null
      const joinFilters = [
        filters?.assignee_id
          ? { table: 'issue_assignees' as const, column: 'profile_id' as const, value: filters.assignee_id }
          : null,
        filters?.label_id
          ? { table: 'issue_labels' as const, column: 'label_id' as const, value: filters.label_id }
          : null,
        filters?.cycle_id
          ? { table: 'cycle_issues' as const, column: 'cycle_id' as const, value: filters.cycle_id }
          : null,
        filters?.module_id
          ? { table: 'module_issues' as const, column: 'module_id' as const, value: filters.module_id }
          : null,
      ].filter((filter): filter is NonNullable<typeof filter> => Boolean(filter))

      for (const filter of joinFilters) {
        const issueIds = await fetchFilteredIssueIds(client, { organisationId, ...filter })
        filteredIssueIds = intersectIssueIds(filteredIssueIds, issueIds)
        if (filteredIssueIds.size === 0) return []
      }

      let query: KbBuilder = liveRows(
        scoped(client.from('issues').select(ISSUE_SELECT), organisationId),
      ).order('created_at', { ascending: false })

      if (filteredIssueIds) {
        query = query.in('id', Array.from(filteredIssueIds))
      }

      if (filters?.project_id) {
        query = query.eq('project_id', filters.project_id)
      }

      if (filters?.team_id !== undefined) {
        query = filters.team_id ? query.eq('team_id', filters.team_id) : query.is('team_id', null)
      }

      if (filters?.state_id) {
        query = query.eq('state_id', filters.state_id)
      }

      if (filters?.priority) {
        query = query.eq('priority', filters.priority)
      }

      if (filters?.target === 'overdue') {
        query = query.lt('target_date', new Date().toISOString().slice(0, 10)).is('completed_at', null)
      } else if (filters?.target === 'due_soon') {
        const today = new Date()
        const soon = new Date(today)
        soon.setDate(today.getDate() + 7)
        query = query
          .gte('target_date', today.toISOString().slice(0, 10))
          .lte('target_date', soon.toISOString().slice(0, 10))
          .is('completed_at', null)
      } else if (filters?.target === 'no_target') {
        query = query.is('target_date', null)
      }

      if (filters?.query?.trim()) {
        const term = filters.query.trim().replace(/[%_,]/g, ' ')
        query = query.or(`title.ilike.%${term}%,description_text.ilike.%${term}%`)
      }

      const rows = await unwrap(query)
      return (rows ?? []).map(toIssue)
    },
  }

  const mutations = {
    create: async (input: IssueInput): Promise<Issue> => {
      const payload = {
        organisation_id: input.organisation_id,
        project_id: input.project_id,
        title: input.title.trim(),
        description_json: input.description_json ?? undefined,
        description_html: input.description_html?.trim() || null,
        description_text: input.description_text?.trim() || null,
        priority: input.priority,
        state_id: input.state_id || null,
        team_id: input.team_id === undefined ? undefined : input.team_id || null,
        estimate_point_id: input.estimate_point_id || null,
        start_date: input.start_date || null,
        target_date: input.target_date || null,
      }

      const row = await unwrap(client.from('issues').insert(payload).select(ISSUE_SELECT).single())
      const issue = toIssue(row)
      await fireAndForget(
        journalIssueActivity(client, {
          organisationId: input.organisation_id,
          projectId: issue.project_id,
          issueId: issue.id,
          event: 'issue.created',
          title: 'Created issue',
          entity: 'issue',
          entityId: issue.id,
          current: {
            title: issue.title,
            priority: issue.priority,
            state_id: issue.state_id,
            team_id: issue.team_id,
          },
        }),
      )
      return issue
    },

    update: async (input: IssueUpdateInput): Promise<Issue> => {
      const { id, organisation_id, ...rest } = input
      const previousIssue = await fetch.byId(organisation_id, id)
      const payload = {
        ...rest,
        title: input.title?.trim(),
        description_html: input.description_html?.trim() || input.description_html,
        description_text: input.description_text?.trim() || input.description_text,
        state_id: input.state_id === undefined ? undefined : input.state_id || null,
        team_id: input.team_id === undefined ? undefined : input.team_id || null,
        estimate_point_id:
          input.estimate_point_id === undefined ? undefined : input.estimate_point_id || null,
        updated_by: undefined,
      }

      const row = await unwrap(
        scoped(client.from('issues').update(payload), organisation_id)
          .eq('id', id)
          .select(ISSUE_SELECT)
          .single(),
      )
      const issue = toIssue(row)
      await fireAndForget(
        journalIssueActivity(client, {
          organisationId: organisation_id,
          projectId: issue.project_id,
          issueId: issue.id,
          event: 'issue.updated',
          title: 'Updated issue',
          entity: 'issue',
          entityId: issue.id,
          previous: {
            title: previousIssue.title,
            priority: previousIssue.priority,
            state_id: previousIssue.state_id,
            team_id: previousIssue.team_id,
            estimate_point_id: previousIssue.estimate_point_id,
            target_date: previousIssue.target_date,
          },
          current: {
            title: issue.title,
            priority: issue.priority,
            state_id: issue.state_id,
            team_id: issue.team_id,
            estimate_point_id: issue.estimate_point_id,
            target_date: issue.target_date,
          },
        }),
      )
      return issue
    },
  }

  const invalidates = {
    // The Activity key needs the persisted result's ID: IssueInput has no id, and an
    // update refreshes only Issue-scoped data — Project summary counts are unaffected.
    create: (input: IssueInput, issue: Issue) => [
      issueKeys.all(input.organisation_id),
      issueKeys.activities(input.organisation_id, issue.id),
      projectKeys.summary(input.organisation_id),
    ],
    update: (input: IssueUpdateInput, issue: Issue) => [
      issueKeys.all(input.organisation_id),
      issueKeys.activities(input.organisation_id, issue.id),
    ],
  }

  return { keys, fetch, mutations, invalidates }
}