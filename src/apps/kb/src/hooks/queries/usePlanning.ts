import { useQuery } from '@tanstack/react-query'
import { kbClient } from '../../api/client'
import { createPlanningModule } from '../../api/planning'
import { planningKeys } from '../../api/planning/kbKeys'
import { bindMutation, bindQuery } from './bindings'

const planningModule = createPlanningModule(kbClient)

// Hand-rolled queries: object-input fetchers with an optional projectId
// (bindQuery demands positional ids).
export const useCycles = (organisationId: string | null, projectId?: string | null, enabled = true) =>
  useQuery({
    queryKey: planningKeys.cycles(organisationId, projectId),
    queryFn: () => planningModule.fetch.cycles({ organisationId: organisationId ?? '', projectId }),
    enabled: Boolean(enabled && organisationId),
  })

export const useModules = (organisationId: string | null, projectId?: string | null, enabled = true) =>
  useQuery({
    queryKey: planningKeys.modules(organisationId, projectId),
    queryFn: () => planningModule.fetch.modules({ organisationId: organisationId ?? '', projectId }),
    enabled: Boolean(enabled && organisationId),
  })

export const useEstimatePoints = (organisationId: string | null, projectId?: string | null) =>
  useQuery({
    queryKey: planningKeys.estimatePoints(organisationId, projectId),
    queryFn: () => planningModule.fetch.estimatePoints({ organisationId: organisationId ?? '', projectId }),
    enabled: Boolean(organisationId),
  })

export const useIssueCycleLinks = bindQuery(planningModule, 'issueCycleLinks')

export const useCycleIssueLinks = (organisationId: string | null, projectId?: string | null, enabled = true) =>
  useQuery({
    queryKey: planningKeys.cycleIssues(organisationId, projectId),
    queryFn: () => planningModule.fetch.cycleIssueLinks({ organisationId: organisationId ?? '', projectId }),
    enabled: Boolean(enabled && organisationId),
  })

export const useIssueModuleLinks = bindQuery(planningModule, 'issueModuleLinks')

export const useModuleIssueLinks = (organisationId: string | null, projectId?: string | null, enabled = true) =>
  useQuery({
    queryKey: planningKeys.moduleIssues(organisationId, projectId),
    queryFn: () => planningModule.fetch.moduleIssueLinks({ organisationId: organisationId ?? '', projectId }),
    enabled: Boolean(enabled && organisationId),
  })

export const useCreateCycle = bindMutation(planningModule, 'createCycle')
export const useCreateModule = bindMutation(planningModule, 'createModule')
export const useAddIssueCycleLink = bindMutation(planningModule, 'addIssueCycleLink')
export const useRemoveIssueCycleLink = bindMutation(planningModule, 'removeIssueCycleLink')
export const useAddIssueModuleLink = bindMutation(planningModule, 'addIssueModuleLink')
export const useRemoveIssueModuleLink = bindMutation(planningModule, 'removeIssueModuleLink')