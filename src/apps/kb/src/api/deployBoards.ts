// Project deploy boards (table project_deploy_boards) — the per-project board
// list plus the unauthenticated public board reads (plan §3.7 recipe).
import type { KbClient } from './client'
import { liveRows, scoped, unwrap } from './runtime'
import { deployBoardKeys } from './deployBoards/kbKeys'
import type {
  ProjectDeployBoard,
  ProjectDeployBoardInput,
  ProjectDeployBoardUpdateInput,
  PublicDeployBoard,
  PublicDeployBoardIssue,
} from '../types'

type PublicDeployBoardResponse = {
  board: PublicDeployBoard | null
  issues: PublicDeployBoardIssue[]
}

const PROJECT_DEPLOY_BOARD_SELECT = `
  id,
  organisation_id,
  project_id,
  name,
  slug,
  title,
  description_text,
  status,
  payload,
  created_by,
  created_at,
  updated_at,
  deleted_at
`

export const buildDeployBoardSlug = (value: string) =>
  value
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64)

export const createDeployBoardsModule = (client: KbClient) => {
  // Public deploy boards are unauthenticated reads. The anon role has no direct
  // table/view access, so these go through the open-kb-public-deploy-board Edge
  // Function, which applies the public/active/not-deleted filters with the
  // service role.
  const fetchPublicDeployBoardData = async (slug: string): Promise<PublicDeployBoardResponse> => {
    const trimmed = slug.trim()
    if (!trimmed) return { board: null, issues: [] }

    const { data, error } = await client.functions.invoke<PublicDeployBoardResponse>(
      'open-kb-public-deploy-board',
      { body: { slug: trimmed } },
    )

    if (error) throw error

    return {
      board: data?.board ?? null,
      issues: data?.issues ?? [],
    }
  }

  const keys = {
    project: deployBoardKeys.project,
  }

  const fetch = {
    project: async (organisationId: string, projectId: string): Promise<ProjectDeployBoard[]> => {
      const rows = await unwrap(
        liveRows(
          scoped(client.from('project_deploy_boards').select(PROJECT_DEPLOY_BOARD_SELECT), organisationId).eq(
            'project_id',
            projectId,
          ),
        ).order('created_at', { ascending: false }),
      )
      return (rows ?? []) as ProjectDeployBoard[]
    },
    publicBoard: async (slug: string): Promise<PublicDeployBoard | null> => {
      const { board } = await fetchPublicDeployBoardData(slug)
      return board
    },
    publicIssues: async (slug: string): Promise<PublicDeployBoardIssue[]> => {
      const { issues } = await fetchPublicDeployBoardData(slug)
      return issues
    },
  }

  const mutations = {
    create: async (input: ProjectDeployBoardInput): Promise<ProjectDeployBoard> => {
      const slug = buildDeployBoardSlug(input.slug)
      const payload = {
        organisation_id: input.organisation_id,
        project_id: input.project_id,
        issue_id: null,
        name: input.title?.trim() || slug,
        slug,
        title: input.title?.trim() || null,
        description_text: input.description_text?.trim() || null,
        status: input.status || 'active',
        payload: {},
      }

      const row = await unwrap(
        client.from('project_deploy_boards').insert(payload).select(PROJECT_DEPLOY_BOARD_SELECT).single(),
      )
      return row as ProjectDeployBoard
    },
    update: async ({
      id,
      organisation_id,
      project_id,
      ...input
    }: ProjectDeployBoardUpdateInput): Promise<ProjectDeployBoard> => {
      const payload = {
        ...input,
        slug: input.slug === undefined ? undefined : buildDeployBoardSlug(input.slug),
        title: input.title?.trim() || input.title,
        name: input.title?.trim() || input.title,
        description_text: input.description_text?.trim() || input.description_text,
        issue_id: null,
      }

      const row = await unwrap(
        client
          .from('project_deploy_boards')
          .update(payload)
          .eq('organisation_id', organisation_id)
          .eq('project_id', project_id)
          .eq('id', id)
          .select(PROJECT_DEPLOY_BOARD_SELECT)
          .single(),
      )
      return row as ProjectDeployBoard
    },
    // Project-scoped match (organisation + project + id): the map's org+id
    // helper does not fit, so this writer owns its match explicitly.
    delete: async ({
      organisationId,
      projectId,
      boardId,
    }: {
      organisationId: string
      projectId: string
      boardId: string
    }) => {
      const { error } = await client
        .from('project_deploy_boards')
        .update({ deleted_at: new Date().toISOString() })
        .eq('organisation_id', organisationId)
        .eq('project_id', projectId)
        .eq('id', boardId)

      if (error) throw error
    },
  }

  const invalidates = {
    create: (input: ProjectDeployBoardInput) => [
      deployBoardKeys.project(input.organisation_id, input.project_id),
    ],
    update: (input: ProjectDeployBoardUpdateInput) => [
      deployBoardKeys.project(input.organisation_id, input.project_id),
    ],
    delete: (input: { organisationId: string; projectId: string; boardId: string }) => [
      deployBoardKeys.project(input.organisationId, input.projectId),
    ],
  }

  return { keys, fetch, mutations, invalidates }
}