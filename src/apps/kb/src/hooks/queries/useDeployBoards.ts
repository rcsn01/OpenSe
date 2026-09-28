import { useQuery } from '@tanstack/react-query'
import { kbClient } from '../../api/client'
import { createDeployBoardsModule } from '../../api/deployBoards'
import { deployBoardKeys } from '../../api/deployBoards/kbKeys'
import { bindMutation, bindQuery } from './bindings'

const deployBoardsModule = createDeployBoardsModule(kbClient)

export const useProjectDeployBoards = bindQuery(deployBoardsModule, 'project')

// Slug-keyed queries stay hand-rolled — bindQuery keys are (organisation, id).
export const usePublicDeployBoard = (slug: string | null) =>
  useQuery({
    queryKey: deployBoardKeys.publicBoard(slug),
    queryFn: () => deployBoardsModule.fetch.publicBoard(slug ?? ''),
    enabled: Boolean(slug),
  })

export const usePublicDeployBoardIssues = (slug: string | null) =>
  useQuery({
    queryKey: deployBoardKeys.publicIssues(slug),
    queryFn: () => deployBoardsModule.fetch.publicIssues(slug ?? ''),
    enabled: Boolean(slug),
  })

export const useCreateProjectDeployBoard = bindMutation(deployBoardsModule, 'create')
export const useUpdateProjectDeployBoard = bindMutation(deployBoardsModule, 'update')
export const useDeleteProjectDeployBoard = bindMutation(deployBoardsModule, 'delete')