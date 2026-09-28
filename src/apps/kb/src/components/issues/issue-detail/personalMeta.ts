import type { Issue } from '../../../types'
import { getProjectIssuePath } from '../../../lib/projectRoutes'

/**
 * The shared `{title, description, status, route, identifier}` object that the
 * favorite payload and the recent-visit payload build identically today (plan
 * §10). Callers spread it with `kind`/`projectId`/`issueId` (plus
 * `organisationId`/`profileId`); the parity between the two former copies is
 * pinned by `personalMeta.test.ts`.
 */
export const buildIssuePersonalMeta = (
  issue: Pick<Issue, 'id' | 'project_id' | 'title' | 'description_text' | 'priority'>,
  identifier: string,
) => ({
  title: issue.title,
  description: issue.description_text,
  status: issue.priority,
  route: getProjectIssuePath(issue.project_id, issue.id),
  identifier,
})