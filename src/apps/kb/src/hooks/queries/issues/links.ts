import { createLinksModule } from '../../../api/issues/concepts/links'
import { kbClient } from '../../../api/issues/client'
import { bindMutation, bindQuery } from './bindings'

const linksModule = createLinksModule(kbClient)

export const useIssueLinks = bindQuery(linksModule, 'forIssue')
export const useAddIssueLink = bindMutation(linksModule, 'add')
export const useRemoveIssueLink = bindMutation(linksModule, 'remove')