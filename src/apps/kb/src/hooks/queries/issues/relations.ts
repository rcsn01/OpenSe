import { createRelationsModule } from '../../../api/issues/concepts/relations'
import { kbClient } from '../../../api/issues/client'
import { bindMutation, bindQuery } from './bindings'

const relationsModule = createRelationsModule(kbClient)

export const useIssueRelations = bindQuery(relationsModule, 'forIssue')
export const useAddIssueRelation = bindMutation(relationsModule, 'add')
export const useRemoveIssueRelation = bindMutation(relationsModule, 'remove')