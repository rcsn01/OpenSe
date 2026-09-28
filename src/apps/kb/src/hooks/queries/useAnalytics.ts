import { useQuery } from '@tanstack/react-query'
import { kbClient } from '../../api/client'
import { createAnalyticsModule } from '../../api/analytics'
import { analyticsKeys } from '../../api/analytics/kbKeys'

const analyticsModule = createAnalyticsModule(kbClient)

// Hand-rolled: a one-argument query (bindQuery demands a second id).
export const useAnalyticsSummary = (organisationId: string | null) =>
  useQuery({
    queryKey: analyticsKeys.summary(organisationId),
    queryFn: () => analyticsModule.fetch.summary(organisationId ?? ''),
    enabled: Boolean(organisationId),
  })