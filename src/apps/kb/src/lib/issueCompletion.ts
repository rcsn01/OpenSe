import type { Issue } from '../types'

/**
 * The base "Is this Issue complete?" rule (plan §10): `completed_at` or a
 * completed-group State — no state-name substring heuristic, which the detail
 * surface never had. The draft composes it with the draft-state variant
 * (`isIssueComplete(issue) || draftStateComplete`) to reproduce today's
 * IssueDetailContent truth table; candidate 2 (the view-shaping module) adopts
 * this home for the five copies elsewhere.
 */
export const isIssueComplete = (
  issue: Pick<Issue, 'completed_at' | 'state'>,
): boolean => Boolean(issue.completed_at || issue.state?.group_key === 'completed')