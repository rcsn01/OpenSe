import {
  useAddIssueCycleLink,
  useCycles,
  useIssueCycleLinks,
  useRemoveIssueCycleLink,
} from '../../../../hooks/queries/usePlanning'
import type { Issue } from '../../../../types'
import { useLinkListConcern } from './linkListConcern'

export const useCycleLinksConcern = (issue: Issue, organisationId: string) =>
  useLinkListConcern(issue, organisationId, {
    useItems: useIssueCycleLinks,
    useOptions: useCycles,
    useAdd: useAddIssueCycleLink,
    useRemove: useRemoveIssueCycleLink,
    linkedId: (link) => link.cycle_id,
    optionId: (cycle) => cycle.id,
    itemLabel: (link) => link.cycle?.name ?? 'Unknown cycle',
    optionLabel: (cycle) => cycle.name,
    buildAddInput: (issue, organisationId, cycleId) => ({
      organisationId,
      projectId: issue.project_id,
      issueId: issue.id,
      cycleId,
    }),
    buildRemoveInput: (_issue, organisationId, linkId) => ({ organisationId, linkId }),
    nouns: {
      added: 'Cycle added',
      removed: 'Cycle removed',
      addFailed: 'Failed to add cycle',
      removeFailed: 'Failed to remove cycle',
    },
  })
