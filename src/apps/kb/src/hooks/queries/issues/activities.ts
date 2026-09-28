import { createActivitiesModule } from '../../../api/issues/concepts/activities'
import { kbClient } from '../../../api/client'
import { bindQuery } from '../bindings'

const activitiesModule = createActivitiesModule(kbClient)

export const useIssueActivities = bindQuery(activitiesModule, 'forIssue')