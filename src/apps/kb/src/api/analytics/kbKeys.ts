// The single query key today's useAnalyticsSummary inlines as a raw literal.
export const analyticsKeys = {
  summary: (organisationId: string | null) => ['open-kb', 'analytics-summary', organisationId] as const,
}