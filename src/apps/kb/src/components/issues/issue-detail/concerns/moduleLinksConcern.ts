import {
  useAddIssueModuleLink,
  useIssueModuleLinks,
  useModules,
  useRemoveIssueModuleLink,
} from '../../../../hooks/queries/usePlanning'
import type { Issue } from '../../../../types'
import { useLinkListConcern } from './linkListConcern'

export const useModuleLinksConcern = (issue: Issue, organisationId: string) =>
  useLinkListConcern(issue, organisationId, {
    useItems: useIssueModuleLinks,
    useOptions: useModules,
    useAdd: useAddIssueModuleLink,
    useRemove: useRemoveIssueModuleLink,
    linkedId: (link) => link.module_id,
    optionId: (projectModule) => projectModule.id,
    itemLabel: (link) => link.module?.name ?? 'Unknown module',
    optionLabel: (projectModule) => projectModule.name,
    buildAddInput: (issue, organisationId, moduleId) => ({
      organisationId,
      projectId: issue.project_id,
      issueId: issue.id,
      moduleId,
    }),
    buildRemoveInput: (_issue, organisationId, linkId) => ({ organisationId, linkId }),
    nouns: {
      added: 'Module added',
      removed: 'Module removed',
      addFailed: 'Failed to add module',
      removeFailed: 'Failed to remove module',
    },
  })
