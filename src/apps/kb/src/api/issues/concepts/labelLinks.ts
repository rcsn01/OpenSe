// Issue↔label links (table issue_labels) with embedded label projection (plan §4: labelLinks concept).
import type { IssueLabel, IssueLabelLink } from '../../../types'
import type { KbClient, KbRow } from '../../client'
import { issueKeys } from '../kbKeys'
import { fireAndForget, journalIssueActivity, liveRows, normalizeSingle, scoped, softDelete, unwrap } from '../../runtime'

export const ISSUE_LABEL_SELECT = `
  id,
  organisation_id,
  project_id,
  issue_id,
  label_id,
  label:labels(id, organisation_id, project_id, name, color, parent_id)
`

export interface AddIssueLabelLinkInput {
  organisationId: string
  projectId: string
  issueId: string
  labelId: string
}

export interface RemoveIssueLabelLinkInput {
  organisationId: string
  issueId: string
  linkId: string
}

type LabelLinkRow = IssueLabelLink & { label: IssueLabel | IssueLabel[] | null }

const toLabelLinkRow = (row: KbRow): LabelLinkRow => row as unknown as LabelLinkRow

const withNormalizedLabel = (row: LabelLinkRow): IssueLabelLink => ({
  ...row,
  label: normalizeSingle(row.label),
})

export const createLabelLinksModule = (client: KbClient) => {
  const keys = {
    forIssue: issueKeys.labelLinks,
  }

  const fetch = {
    forIssue: async (organisationId: string, issueId: string): Promise<IssueLabelLink[]> => {
      const rows = (await unwrap(
        liveRows(
          scoped(client.from('issue_labels').select(ISSUE_LABEL_SELECT), organisationId).eq('issue_id', issueId),
        ).order('created_at', { ascending: true }),
      )).map(toLabelLinkRow)
      return rows.map(withNormalizedLabel)
    },
  }

  const mutations = {
    add: async (input: AddIssueLabelLinkInput): Promise<IssueLabelLink> => {
      const row = await unwrap(
        client
          .from('issue_labels')
          .insert({
            organisation_id: input.organisationId,
            project_id: input.projectId,
            issue_id: input.issueId,
            label_id: input.labelId,
          })
          .select(ISSUE_LABEL_SELECT)
          .single(),
      ).then((data) => toLabelLinkRow(data))

      await fireAndForget(
        journalIssueActivity(client, {
          organisationId: input.organisationId,
          projectId: input.projectId,
          issueId: input.issueId,
          event: 'label.added',
          title: 'Added label',
          description: normalizeSingle(row.label)?.name,
          entity: 'issue_label',
          entityId: row.id,
          current: { label_id: input.labelId },
        }),
      )
      return withNormalizedLabel(row)
    },

    remove: async (input: RemoveIssueLabelLinkInput): Promise<void> => {
      const { data } = await scoped(client.from('issue_labels').select(ISSUE_LABEL_SELECT), input.organisationId)
        .eq('id', input.linkId)
        .maybeSingle()
      const link = data ? toLabelLinkRow(data) : null

      // issue_labels soft-deletes write only deleted_at — no status column in the payload.
      await softDelete(client, 'issue_labels', input.organisationId, input.linkId)

      if (link?.project_id && link.issue_id) {
        await fireAndForget(
          journalIssueActivity(client, {
            organisationId: input.organisationId,
            projectId: link.project_id,
            issueId: link.issue_id,
            event: 'label.removed',
            title: 'Removed label',
            description: normalizeSingle(link.label)?.name,
            entity: 'issue_label',
            entityId: input.linkId,
            previous: { label_id: link.label_id },
          }),
        )
      }
    },
  }

  const invalidates = {
    add: (input: AddIssueLabelLinkInput) => [
      issueKeys.labelLinks(input.organisationId, input.issueId),
      issueKeys.activities(input.organisationId, input.issueId),
    ],
    remove: (input: RemoveIssueLabelLinkInput) => [
      issueKeys.labelLinks(input.organisationId, input.issueId),
      issueKeys.activities(input.organisationId, input.issueId),
    ],
  }

  return { keys, fetch, mutations, invalidates }
}