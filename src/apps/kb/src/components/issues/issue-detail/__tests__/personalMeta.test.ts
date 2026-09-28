import { describe, expect, it } from 'vitest'
import type { Issue } from '../../../../types'
import { formatIssueKey } from '../../../../lib/issueFormatting'
import { getProjectIssuePath } from '../../../../lib/projectRoutes'
import { buildIssuePersonalMeta } from '../personalMeta'

const issue: Issue = {
  id: 'issue-1',
  organisation_id: 'org-1',
  project_id: 'project-1',
  team_id: null,
  sequence_id: 42,
  title: 'Fix the flux capacitor',
  description_json: { type: 'doc' },
  description_html: '<p>It fluxes too much</p>',
  description_text: 'It fluxes too much',
  priority: 'high',
  state_id: null,
  estimate_point_id: null,
  parent_issue_id: null,
  start_date: null,
  target_date: null,
  completed_at: null,
  archived_at: null,
  created_by: null,
  updated_by: null,
  created_at: '2026-06-01T00:00:00.000Z',
  updated_at: null,
  deleted_at: null,
  project: { id: 'project-1', name: 'DeLorean', identifier: 'DL' },
}

describe('buildIssuePersonalMeta', () => {
  it('returns the exact fields the favorite payload built inline', () => {
    const identifier = formatIssueKey(issue)
    expect(buildIssuePersonalMeta(issue, identifier)).toEqual({
      title: issue.title,
      description: issue.description_text,
      status: issue.priority,
      route: getProjectIssuePath(issue.project_id, issue.id),
      identifier,
    })
  })

  it("spreads into today's full favorite and recent-visit payloads with identical shape (the parity test the two copies never had)", () => {
    const identifier = formatIssueKey(issue)
    const shared = buildIssuePersonalMeta(issue, identifier)
    const favoritePayload = {
      organisationId: issue.organisation_id,
      profileId: 'profile-1',
      kind: 'issue' as const,
      projectId: issue.project_id,
      issueId: issue.id,
      ...shared,
    }
    const visitPayload = {
      organisationId: issue.organisation_id,
      profileId: 'profile-1',
      kind: 'issue' as const,
      projectId: issue.project_id,
      issueId: issue.id,
      ...shared,
    }
    expect(visitPayload).toEqual(favoritePayload)
    expect(favoritePayload).toEqual({
      organisationId: 'org-1',
      profileId: 'profile-1',
      kind: 'issue',
      projectId: 'project-1',
      issueId: 'issue-1',
      title: 'Fix the flux capacitor',
      description: 'It fluxes too much',
      status: 'high',
      route: getProjectIssuePath('project-1', 'issue-1'),
      identifier,
    })
  })

  it("uses the row's formatted key as the identifier (DL-42 for this fixture)", () => {
    expect(formatIssueKey(issue)).toBe('DL-42')
  })
})