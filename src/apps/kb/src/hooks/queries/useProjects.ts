import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'
import { kbClient } from '../../api/client'
import { createProjectsModule } from '../../api/projects'
import { projectKeys } from '../../api/projects/kbKeys'
import { bindMutation, bindQuery } from './bindings'
import type { ProjectUpdateInput } from '../../types'

const projectsModule = createProjectsModule(kbClient)

// Hand-rolled queries: one-argument fetchers (bindQuery demands a second id).
export const useProjects = (organisationId: string | null) =>
  useQuery({
    queryKey: projectKeys.all(organisationId),
    queryFn: () => projectsModule.fetch.all(organisationId ?? ''),
    enabled: Boolean(organisationId),
  })

export const useProject = bindQuery(projectsModule, 'byId')

export const useProjectSummary = (organisationId: string | null) =>
  useQuery({
    queryKey: projectKeys.summary(organisationId),
    queryFn: () => projectsModule.fetch.summary(organisationId ?? ''),
    enabled: Boolean(organisationId),
  })

export const useProjectMembers = bindQuery(projectsModule, 'members')
export const useProjectTabs = bindQuery(projectsModule, 'tabs')

export const useCreateProject = bindMutation(projectsModule, 'create')

// The update writes the detail cache; it keeps the hand-rolled onSuccess
// (the issue.ts pattern) with module.invalidates inlined.
export const useUpdateProject = () => {
  const queryClient = useQueryClient()

  return useMutation({
    mutationFn: (input: ProjectUpdateInput) => projectsModule.mutations.update(input),
    onSuccess: async (project, input) => {
      queryClient.setQueryData(projectKeys.detail(input.organisation_id, project.id), project)
      await Promise.all(
        projectsModule.invalidates.update(input).map((queryKey) =>
          queryClient.invalidateQueries({ queryKey }),
        ),
      )
    },
  })
}

export const useUpsertProjectMember = bindMutation(projectsModule, 'upsertMember')
export const useRemoveProjectMember = bindMutation(projectsModule, 'removeMember')
export const useAddProjectTab = bindMutation(projectsModule, 'addTab')
export const useUpdateProjectTab = bindMutation(projectsModule, 'updateTab')
export const useRemoveProjectTab = bindMutation(projectsModule, 'removeTab')