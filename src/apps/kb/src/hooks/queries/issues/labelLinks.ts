import { createLabelLinksModule } from '../../../api/issues/concepts/labelLinks'
import { kbClient } from '../../../api/issues/client'
import { bindMutation, bindQuery } from './bindings'

const labelLinksModule = createLabelLinksModule(kbClient)

export const useIssueLabelLinks = bindQuery(labelLinksModule, 'forIssue')
export const useAddIssueLabelLink = bindMutation(labelLinksModule, 'add')
export const useRemoveIssueLabelLink = bindMutation(labelLinksModule, 'remove')