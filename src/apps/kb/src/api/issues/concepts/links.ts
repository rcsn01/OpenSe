// External issue links (plan §4: links concept).
import type { IssueExternalLink, IssueLinkType } from '../../../types'
import type { KbClient, KbRow } from '../../client'
import { issueKeys } from '../kbKeys'
import { fireAndForget, journalIssueActivity, liveRows, scoped, softDelete, unwrap } from '../../runtime'

export const ISSUE_LINK_SELECT = `
  id,
  organisation_id,
  project_id,
  issue_id,
  title,
  url,
  link_type,
  description_text,
  status,
  created_by,
  created_at,
  updated_at,
  deleted_at
`

export interface AddIssueLinkInput {
  organisationId: string
  projectId: string
  issueId: string
  title?: string | null
  url: string
  linkType: IssueLinkType
}

export interface RemoveIssueLinkInput {
  organisationId: string
  issueId: string
  linkId: string
}

const toIssueLink = (row: KbRow): IssueExternalLink => row as unknown as IssueExternalLink

const normalizeUrl = (value: string) => {
  const trimmed = value.trim()
  const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `https://${trimmed}`
  return new URL(withProtocol).toString()
}

export const createLinksModule = (client: KbClient) => {
  const keys = {
    forIssue: issueKeys.links,
  }

  const fetch = {
    forIssue: async (organisationId: string, issueId: string): Promise<IssueExternalLink[]> => {
      const rows = await unwrap(
        liveRows(
          scoped(client.from('issue_links').select(ISSUE_LINK_SELECT), organisationId).eq('issue_id', issueId),
        ).order('created_at', { ascending: false }),
      )
      return (rows ?? []).map(toIssueLink)
    },
  }

  const mutations = {
    add: async (input: AddIssueLinkInput): Promise<IssueExternalLink> => {
      const normalizedUrl = normalizeUrl(input.url)
      const displayTitle = input.title?.trim() || new URL(normalizedUrl).hostname

      const row = await unwrap(
        client
          .from('issue_links')
          .insert({
            organisation_id: input.organisationId,
            project_id: input.projectId,
            issue_id: input.issueId,
            title: displayTitle,
            url: normalizedUrl,
            link_type: input.linkType,
            description_text: normalizedUrl,
            status: 'active',
          })
          .select(ISSUE_LINK_SELECT)
          .single(),
      )
      const link = toIssueLink(row)
      await fireAndForget(
        journalIssueActivity(client, {
          organisationId: input.organisationId,
          projectId: input.projectId,
          issueId: input.issueId,
          event: 'link.added',
          title: 'Added link',
          description: link.title ?? normalizedUrl,
          entity: 'issue_link',
          entityId: link.id,
          current: { url: normalizedUrl, link_type: input.linkType },
        }),
      )
      return link
    },

    remove: async (input: RemoveIssueLinkInput): Promise<void> => {
      const { data } = await scoped(client.from('issue_links').select(ISSUE_LINK_SELECT), input.organisationId)
        .eq('id', input.linkId)
        .maybeSingle()
      const link = data ? toIssueLink(data) : null

      await softDelete(client, 'issue_links', input.organisationId, input.linkId)

      if (link?.project_id && link.issue_id) {
        await fireAndForget(
          journalIssueActivity(client, {
            organisationId: input.organisationId,
            projectId: link.project_id,
            issueId: link.issue_id,
            event: 'link.removed',
            title: 'Removed link',
            description: link.title ?? link.url,
            entity: 'issue_link',
            entityId: input.linkId,
            previous: { url: link.url, link_type: link.link_type },
          }),
        )
      }
    },
  }

  const invalidates = {
    add: (input: AddIssueLinkInput) => [
      issueKeys.links(input.organisationId, input.issueId),
      issueKeys.activities(input.organisationId, input.issueId),
    ],
    remove: (input: RemoveIssueLinkInput) => [
      issueKeys.links(input.organisationId, input.issueId),
      issueKeys.activities(input.organisationId, input.issueId),
    ],
  }

  return { keys, fetch, mutations, invalidates }
}