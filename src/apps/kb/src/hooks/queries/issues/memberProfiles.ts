import { useQuery } from '@tanstack/react-query'
import { createMemberProfilesModule } from '../../../api/issues/concepts/memberProfiles'
import { kbClient } from '../../../api/issues/client'
import { issueKeys } from '../../../api/issues/kbKeys'

const memberProfilesModule = createMemberProfilesModule(kbClient)

export const useOrganisationMemberProfiles = (organisationId: string | null, enabled = true) =>
  useQuery({
    queryKey: issueKeys.memberProfiles(organisationId),
    queryFn: () => memberProfilesModule.fetch.all(organisationId ?? ''),
    enabled: Boolean(enabled && organisationId),
  })