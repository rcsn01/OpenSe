import { useQuery } from '@tanstack/react-query'
import { createLabelsModule } from '../../../api/issues/concepts/labels'
import { kbClient } from '../../../api/issues/client'
import { issueKeys } from '../../../api/issues/kbKeys'
import { bindMutation } from './bindings'

const labelsModule = createLabelsModule(kbClient)

export const useIssueLabels = (organisationId: string | null, projectId?: string | null, enabled = true) =>
  useQuery({
    queryKey: issueKeys.labels(organisationId, projectId),
    queryFn: () => labelsModule.fetch.all(organisationId ?? '', projectId),
    enabled: Boolean(enabled && organisationId),
  })

export const useCreateIssueLabel = bindMutation(labelsModule, 'create')