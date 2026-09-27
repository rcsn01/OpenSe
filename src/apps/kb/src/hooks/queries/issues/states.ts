import { useQuery } from '@tanstack/react-query'
import { createStatesModule } from '../../../api/issues/concepts/states'
import { kbClient } from '../../../api/issues/client'
import { issueKeys } from '../../../api/issues/kbKeys'
import { bindMutation } from './bindings'

const statesModule = createStatesModule(kbClient)

export const useIssueStates = (organisationId: string | null, projectId?: string | null, enabled = true) =>
  useQuery({
    queryKey: issueKeys.states(organisationId, projectId),
    queryFn: () => statesModule.fetch.all(organisationId ?? '', projectId),
    enabled: Boolean(enabled && organisationId),
  })

export const useCreateIssueState = bindMutation(statesModule, 'create')