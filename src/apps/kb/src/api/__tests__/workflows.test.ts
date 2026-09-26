import { beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('../../supabaseClient', () => ({
  db: {
    from: vi.fn(),
  },
}))

import { db } from '../../supabaseClient'
import { fetchProjectWorkflowRules } from '../workflows'

const query = (result: unknown) => {
  const builder = {
    select: vi.fn(() => builder),
    eq: vi.fn(() => builder),
    is: vi.fn(() => builder),
    in: vi.fn(() => builder),
    order: vi.fn(() => builder),
    then: (resolve: (value: unknown) => unknown, reject: (reason: unknown) => unknown) =>
      Promise.resolve(result).then(resolve, reject),
  }
  return builder
}

describe('workflow API reads', () => {
  beforeEach(() => vi.clearAllMocks())

  it('rejects the complete project query when an action config is malformed', async () => {
    const rules = query({
      data: [{
        id: '11110000-0000-4000-8000-000000000001',
        organisation_id: '11110000-0000-4000-8000-000000000002',
        project_id: '11110000-0000-4000-8000-000000000003',
        name: 'Triage',
        trigger_event: 'issue_created',
        state_id: null,
        enabled: true,
        sort_order: 10,
        created_at: '2026-06-20T00:00:00.000Z',
        updated_at: null,
        deleted_at: null,
        state: null,
      }],
      error: null,
    })
    const actions = query({
      data: [
        {
          id: '11110000-0000-4000-8000-000000000004',
          organisation_id: '11110000-0000-4000-8000-000000000002',
          project_id: '11110000-0000-4000-8000-000000000003',
          rule_id: '11110000-0000-4000-8000-000000000001',
          action_type: 'add_comment',
          config: { text: 'valid' },
          sort_order: 10,
          created_at: '2026-06-20T00:00:00.000Z',
          updated_at: null,
          deleted_at: null,
        },
        {
          id: '11110000-0000-4000-8000-000000000005',
          organisation_id: '11110000-0000-4000-8000-000000000002',
          project_id: '11110000-0000-4000-8000-000000000003',
          rule_id: '11110000-0000-4000-8000-000000000001',
          action_type: 'assign_users',
          config: { profile_ids: ['private-invalid-id'] },
          sort_order: 20,
          created_at: '2026-06-20T00:00:01.000Z',
          updated_at: null,
          deleted_at: null,
        },
      ],
      error: null,
    })
    vi.mocked(db.from)
      .mockReturnValueOnce(rules as never)
      .mockReturnValueOnce(actions as never)

    const error = await fetchProjectWorkflowRules(
      '11110000-0000-4000-8000-000000000002',
      '11110000-0000-4000-8000-000000000003',
    ).then(() => null, (reason: unknown) => reason)

    expect(error).toBeInstanceOf(Error)
    expect((error as Error).message).toMatch(/workflow action .*profile_ids\[0\]/i)
    expect((error as Error).message).not.toContain('private-invalid-id')
  })
})
