// Issue↔issue relations with related-issue enrichment (plan §4: relations concept).
import type { IssueRelation, IssueRelationType } from '../../../types'
import type { KbClient, KbRow } from '../../client'
import { issueKeys } from '../kbKeys'
import { fireAndForget, issuesById, journalIssueActivity, liveRows, scoped, softDelete, unwrap } from '../../runtime'

export const ISSUE_RELATION_SELECT = `
  id,
  organisation_id,
  project_id,
  issue_id,
  related_issue_id,
  relation_type,
  created_by,
  created_at,
  updated_at,
  deleted_at
`

export interface AddIssueRelationInput {
  organisationId: string
  projectId: string
  issueId: string
  relatedIssueId: string
  relationType: IssueRelationType
}

export interface RemoveIssueRelationInput {
  organisationId: string
  issueId: string
  relationId: string
}

const toRelationRow = (row: KbRow): Omit<IssueRelation, 'related_issue'> => row as unknown as Omit<IssueRelation, 'related_issue'>

export const createRelationsModule = (client: KbClient) => {
  const keys = {
    forIssue: issueKeys.relations,
  }

  const fetch = {
    forIssue: async (organisationId: string, issueId: string): Promise<IssueRelation[]> => {
      const rows = (await unwrap(
        liveRows(
          scoped(client.from('issue_relations').select(ISSUE_RELATION_SELECT), organisationId).eq('issue_id', issueId),
        ).order('created_at', { ascending: true }),
      )).map(toRelationRow)

      const relatedIssuesById = await issuesById(client, organisationId, rows.map((row) => row.related_issue_id))
      return rows.map((row) => ({
        ...row,
        related_issue: row.related_issue_id ? relatedIssuesById.get(row.related_issue_id) ?? null : null,
      }))
    },
  }

  const mutations = {
    add: async (input: AddIssueRelationInput): Promise<IssueRelation> => {
      const row = await unwrap(
        client
          .from('issue_relations')
          .insert({
            organisation_id: input.organisationId,
            project_id: input.projectId,
            issue_id: input.issueId,
            related_issue_id: input.relatedIssueId,
            relation_type: input.relationType,
            status: 'active',
          })
          .select(ISSUE_RELATION_SELECT)
          .single(),
      ).then((data) => toRelationRow(data))

      const relatedIssuesById = await issuesById(client, input.organisationId, [input.relatedIssueId])
      await fireAndForget(
        journalIssueActivity(client, {
          organisationId: input.organisationId,
          projectId: input.projectId,
          issueId: input.issueId,
          event: 'relation.added',
          title: 'Added related issue',
          description: row.related_issue_id ? relatedIssuesById.get(row.related_issue_id)?.title : null,
          entity: 'issue_relation',
          entityId: row.id,
          current: { related_issue_id: input.relatedIssueId, relation_type: input.relationType },
        }),
      )
      return {
        ...row,
        related_issue: row.related_issue_id ? relatedIssuesById.get(row.related_issue_id) ?? null : null,
      }
    },

    remove: async (input: RemoveIssueRelationInput): Promise<void> => {
      const { data } = await scoped(
        client.from('issue_relations').select(ISSUE_RELATION_SELECT),
        input.organisationId,
      )
        .eq('id', input.relationId)
        .maybeSingle()
      const relation = data ? toRelationRow(data) : null

      await softDelete(client, 'issue_relations', input.organisationId, input.relationId)

      if (relation?.project_id && relation.issue_id) {
        await fireAndForget(
          journalIssueActivity(client, {
            organisationId: input.organisationId,
            projectId: relation.project_id,
            issueId: relation.issue_id,
            event: 'relation.removed',
            title: 'Removed related issue',
            entity: 'issue_relation',
            entityId: input.relationId,
            previous: {
              related_issue_id: relation.related_issue_id,
              relation_type: relation.relation_type,
            },
          }),
        )
      }
    },
  }

  const invalidates = {
    add: (input: AddIssueRelationInput) => [
      issueKeys.relations(input.organisationId, input.issueId),
      issueKeys.activities(input.organisationId, input.issueId),
    ],
    remove: (input: RemoveIssueRelationInput) => [
      issueKeys.relations(input.organisationId, input.issueId),
      issueKeys.activities(input.organisationId, input.issueId),
    ],
  }

  return { keys, fetch, mutations, invalidates }
}