import {
  useAddFavorite,
  useFavorites,
  useRemoveFavorite,
} from '../../../../hooks/queries/usePersonal'
import { formatIssueKey } from '../../../../lib/issueFormatting'
import type { Issue } from '../../../../types'
import { runIssueCommand } from '../commands'
import { buildIssuePersonalMeta } from '../personalMeta'

export const useFavoritesConcern = (issue: Issue, organisationId: string, profileId: string | null) => {
  const { data: favorites = [] } = useFavorites(organisationId, profileId)
  const addFavorite = useAddFavorite()
  const removeFavorite = useRemoveFavorite()
  const currentFavorite = favorites.find((favorite) => favorite.name === 'issue' && favorite.issue_id === issue.id)

  const toggle = () => {
    if (!profileId) return
    if (currentFavorite) {
      return runIssueCommand(
        removeFavorite.mutateAsync({ organisationId, favoriteId: currentFavorite.id }),
        { success: 'Removed favorite', error: 'Failed to update favorite' },
      )
    }
    return runIssueCommand(
      addFavorite.mutateAsync({
        organisationId,
        profileId,
        kind: 'issue',
        projectId: issue.project_id,
        issueId: issue.id,
        ...buildIssuePersonalMeta(issue, formatIssueKey(issue)),
      }),
      { success: 'Added favorite', error: 'Failed to update favorite' },
    )
  }

  return {
    favorites,
    currentFavorite,
    toggle,
    pending: addFavorite.isPending || removeFavorite.isPending,
  }
}
