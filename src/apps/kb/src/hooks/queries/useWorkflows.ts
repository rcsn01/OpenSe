import { kbClient } from '../../api/client'
import { createWorkflowsModule } from '../../api/workflows'
import { bindMutation, bindQuery } from './bindings'

const workflowsModule = createWorkflowsModule(kbClient)

export const useProjectWorkflowRules = bindQuery(workflowsModule, 'project')

export const useCreateWorkflowRule = bindMutation(workflowsModule, 'create')
export const useUpdateWorkflowRule = bindMutation(workflowsModule, 'update')
export const useDeleteWorkflowRule = bindMutation(workflowsModule, 'delete')