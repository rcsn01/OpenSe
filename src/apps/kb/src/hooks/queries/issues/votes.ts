import { createVotesModule } from '../../../api/issues/concepts/votes'
import { kbClient } from '../../../api/issues/client'
import { bindMutation, bindQuery } from './bindings'

const votesModule = createVotesModule(kbClient)

export const useIssueVotes = bindQuery(votesModule, 'forIssue')
export const useVoteForIssue = bindMutation(votesModule, 'vote')
export const useRemoveIssueVote = bindMutation(votesModule, 'remove')