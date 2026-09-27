import { useQuery } from '@tanstack/react-query'
import { createBlockersModule } from '../../../api/issues/concepts/blockers'
import { kbClient } from '../../../api/issues/client'
import { issueKeys } from '../../../api/issues/kbKeys'
import { bindMutation, bindQuery } from './bindings'

const blockersModule = createBlockersModule(kbClient)

export const useIssueBlockers = bindQuery(blockersModule, 'forIssue')
export const useAddIssueBlocker = bindMutation(blockersModule, 'add')
export const useRemoveIssueBlocker = bindMutation(blockersModule, 'remove')

export const useIssueBlockersForIssues = (organisationId: string | null, issueIds: string[], enabled = true) =>
  useQuery({
    queryKey: issueKeys.visibleBlockers(organisationId, issueIds),
    queryFn: () => blockersModule.fetch.forIssues(organisationId ?? '', issueIds),
    enabled: Boolean(enabled && organisationId && issueIds.length > 0),
  })