import { useQuery } from '@tanstack/react-query'
import { useCallback, useRef } from 'react'
import { kbClient } from '../../api/client'
import { createPersonalModule } from '../../api/personal'
import type { PersonalItemInput } from '../../api/personal'
import { personalKeys } from '../../api/personal/kbKeys'
import { bindMutation } from './bindings'

const personalModule = createPersonalModule(kbClient)

export const useFavorites = (organisationId: string | null, profileId: string | null) =>
  useQuery({
    queryKey: personalKeys.favorites(organisationId, profileId),
    queryFn: () =>
      personalModule.fetch.favorites({ organisationId: organisationId ?? '', profileId: profileId ?? '' }),
    enabled: Boolean(organisationId && profileId),
  })

export const useRecentVisits = (organisationId: string | null, profileId: string | null) =>
  useQuery({
    queryKey: personalKeys.recent(organisationId, profileId),
    queryFn: () =>
      personalModule.fetch.recent({ organisationId: organisationId ?? '', profileId: profileId ?? '' }),
    enabled: Boolean(organisationId && profileId),
  })

export const useAddFavorite = bindMutation(personalModule, 'addFavorite')
export const useRemoveFavorite = bindMutation(personalModule, 'removeFavorite')
export const useRecordRecentVisit = bindMutation(personalModule, 'recordRecentVisit')

const recentVisitKey = (input: PersonalItemInput) => [
  input.organisationId,
  input.profileId,
  input.kind,
  input.projectId ?? '',
  input.issueId ?? '',
].join(':')

export const useRecordRecentVisitOnce = () => {
  const { mutate } = useRecordRecentVisit()
  const recordedKeysRef = useRef(new Set<string>())

  return useCallback((input: PersonalItemInput) => {
    const key = recentVisitKey(input)
    if (recordedKeysRef.current.has(key)) return

    recordedKeysRef.current.add(key)
    mutate(input, {
      onError: () => {
        recordedKeysRef.current.delete(key)
      },
    })
  }, [mutate])
}