import { useQuery } from '@tanstack/react-query'
import { kbClient } from '../../api/client'
import { createTeamsModule } from '../../api/teams'
import { teamKeys } from '../../api/teams/kbKeys'
import { bindMutation } from './bindings'

const teamsModule = createTeamsModule(kbClient)

export const useTeams = (organisationId: string | null) =>
  useQuery({
    queryKey: teamKeys.all(organisationId),
    queryFn: () => teamsModule.fetch.all(organisationId ?? ''),
    enabled: Boolean(organisationId),
  })

export const useCreateTeam = bindMutation(teamsModule, 'create')
export const useUpdateTeam = bindMutation(teamsModule, 'update')
export const useDeleteTeam = bindMutation(teamsModule, 'delete')

// teamId is optional by design: null fetches every member of the organisation
// (the states.ts pattern — bindQuery demands a non-null second id).
export const useTeamMembers = (organisationId: string | null, teamId?: string | null, enabled = true) =>
  useQuery({
    queryKey: teamKeys.members(organisationId, teamId),
    queryFn: () => teamsModule.fetch.members(organisationId ?? '', teamId),
    enabled: Boolean(enabled && organisationId),
  })

export const useAddTeamMember = bindMutation(teamsModule, 'addMember')
export const useRemoveTeamMember = bindMutation(teamsModule, 'removeMember')