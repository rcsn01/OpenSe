// In-memory KbClient for concept tests (plan §6). Mirrors the PostgREST wire semantics
// the Issue store actually relies on: filter verbs applied to base-table rows, ordered
// multi-sort, to-one/to-many embeds via a declared relation map, embed-path filters,
// !inner row drops, single/maybeSingle, soft inserts with id generation, live-only
// unique-index conflicts, and storage fakes. Undeclared embeds throw loudly instead of
// returning silently-null data.
import type {
  KbClient,
  KbError,
  KbResult,
  KbRow,
  KbStorageBucket,
  KbTable,
  KbTableBuilder,
} from '../client'

type Filter =
  | { kind: 'eq' | 'is' | 'lt' | 'gte' | 'lte'; column: string; value: unknown }
  | { kind: 'in'; column: string; values: readonly unknown[] }
  | { kind: 'or'; clauses: string }

interface OrderSpec {
  column: string
  ascending: boolean
  nullsFirst: boolean
}

interface Relation {
  table: string
  parent: string
  child: string
  many?: boolean
}

// Declared FK edges, keyed by parent table then embed output name (alias ?? table name).
const RELATIONS: Record<string, Record<string, Relation>> = {
  issues: {
    project: { table: 'projects', parent: 'project_id', child: 'id' },
    team: { table: 'teams', parent: 'team_id', child: 'id' },
    state: { table: 'states', parent: 'state_id', child: 'id' },
  },
  issue_labels: {
    label: { table: 'labels', parent: 'label_id', child: 'id' },
  },
  projects: {
    team: { table: 'teams', parent: 'team_id', child: 'id' },
  },
  team_members: {
    profile: { table: 'profiles', parent: 'profile_id', child: 'id' },
  },
  project_members: {
    profile: { table: 'profiles', parent: 'profile_id', child: 'id' },
  },
  draft_issues: {
    project: { table: 'projects', parent: 'project_id', child: 'id' },
  },
  cycles: {
    project: { table: 'projects', parent: 'project_id', child: 'id' },
  },
  modules: {
    project: { table: 'projects', parent: 'project_id', child: 'id' },
  },
  estimates: {
    project: { table: 'projects', parent: 'project_id', child: 'id' },
  },
  estimate_points: {
    estimate: { table: 'estimates', parent: 'estimate_id', child: 'id' },
  },
  cycle_issues: {
    cycle: { table: 'cycles', parent: 'cycle_id', child: 'id' },
  },
  module_issues: {
    module: { table: 'modules', parent: 'module_id', child: 'id' },
  },
  workflow_rules: {
    state: { table: 'states', parent: 'state_id', child: 'id' },
  },
  roles: {
    role_permissions: { table: 'role_permissions', parent: 'id', child: 'role_id', many: true },
  },
  webhook_logs: {
    webhook: { table: 'webhooks', parent: 'webhook_id', child: 'id' },
  },
  organisation_members: {
    profiles: { table: 'profiles', parent: 'user_id', child: 'id' },
    organisations: { table: 'organisations', parent: 'org_id', child: 'id' },
    organisation_member_app_seats: {
      table: 'organisation_member_app_seats',
      parent: 'id',
      child: 'org_member_id',
      many: true,
    },
  },
}

interface SelectToken {
  column: string
}

interface EmbedToken {
  alias: string
  table: string
  mod: string | null
  columns: string
}

type Token = SelectToken | EmbedToken

// Paren-aware comma split — embed columns contain commas inside parens.
const parseSelect = (columns: string): Token[] => {
  const parts: string[] = []
  let depth = 0
  let current = ''
  for (const char of columns) {
    if (char === '(') depth += 1
    if (char === ')') depth -= 1
    if (char === ',' && depth === 0) {
      parts.push(current)
      current = ''
    } else {
      current += char
    }
  }
  if (current.trim()) parts.push(current)

  return parts
    .map((part) => part.trim())
    .filter(Boolean)
    .map((part) => {
      const embedMatch = /^(?:([a-z_][a-z0-9_]*):)?([a-z_][a-z0-9_]*)!([a-z_]+)\((.*)\)$/s.exec(part)
      if (embedMatch) {
        return {
          alias: embedMatch[1] ?? embedMatch[2],
          table: embedMatch[2],
          mod: embedMatch[3],
          columns: embedMatch[4],
        } satisfies EmbedToken
      }
      const plainMatch = /^(?:([a-z_][a-z0-9_]*):)?([a-z_][a-z0-9_]*)\((.*)\)$/s.exec(part)
      if (plainMatch) {
        return {
          alias: plainMatch[1] ?? plainMatch[2],
          table: plainMatch[2],
          mod: null,
          columns: plainMatch[3],
        } satisfies EmbedToken
      }
      return { column: part } satisfies SelectToken
    })
}

const compareValues = (left: unknown, right: unknown): number => {
  if (typeof left === 'number' && typeof right === 'number') return left - right
  const leftString = String(left ?? '')
  const rightString = String(right ?? '')
  if (leftString < rightString) return -1
  if (leftString > rightString) return 1
  return 0
}

const matchesOr = (row: KbRow, clauses: string): boolean =>
  clauses
    .split(',')
    .map((clause) => clause.trim())
    .filter(Boolean)
    .some((clause) => {
      const [column, operator, ...rest] = clause.split('.')
      const value = rest.join('.')
      if (operator === 'is') return value === 'null' ? row[column] == null : row[column] != null
      if (operator === 'eq') return String(row[column] ?? '') === value
      if (operator === 'ilike') {
        const term = value.replaceAll('%', '').toLowerCase()
        return String(row[column] ?? '').toLowerCase().includes(term)
      }
      throw new Error(`kbTestClient: unsupported or-clause operator "${operator}"`)
    })

const matchesFilter = (row: KbRow, filter: Filter): boolean => {
  if (filter.kind === 'or') return matchesOr(row, filter.clauses)
  switch (filter.kind) {
    case 'eq':
      return row[filter.column] === filter.value
    case 'in':
      return (filter.values ?? []).some((value) => row[filter.column] === value)
    case 'is':
      return row[filter.column] == null
    case 'lt':
      return row[filter.column] != null && compareValues(row[filter.column], filter.value) < 0
    case 'gte':
      return row[filter.column] != null && compareValues(row[filter.column], filter.value) >= 0
    case 'lte':
      return row[filter.column] != null && compareValues(row[filter.column], filter.value) <= 0
  }
}

// Embed children for a declared relation of `table`, named by its embed output name.
const relationChildren = (table: string, outputName: string, row: KbRow, tables: Record<string, KbRow[]>): KbRow[] => {
  const relation = RELATIONS[table]?.[outputName]
  if (!relation) throw new Error(`kbTestClient: undeclared embed "${outputName}" on ${table}`)
  return (tables[relation.table] ?? []).filter((child) => child[relation.child] === row[relation.parent])
}

const projectRow = (parentTable: string, row: KbRow, tokens: Token[], tables: Record<string, KbRow[]>): KbRow => {
  const out: KbRow = {}
  for (const token of tokens) {
    if ('column' in token) {
      out[token.column] = row[token.column] ?? null
      continue
    }
    const relation = RELATIONS[parentTable]?.[token.alias]
    if (!relation) throw new Error(`kbTestClient: undeclared embed "${token.alias}" on ${parentTable}`)
    const children = relationChildren(parentTable, token.alias, row, tables)
    const projected = children.map((child) => projectRow(token.table, child, parseSelect(token.columns), tables))
    // !inner only drops parent rows; cardinality comes from the FK relation itself.
    out[token.alias] = relation.many ? projected : (projected[0] ?? null)
  }
  return out
}

const pgrst116 = (multiple: boolean): KbResult<never> => ({
  data: null,
  error: {
    code: 'PGRST116',
    message: multiple
      ? 'JSON object requested, multiple rows returned'
      : 'JSON object requested, no rows returned',
  },
})

interface BuilderState {
  table: string
  mode: 'select' | 'insert' | 'update' | 'upsert' | 'delete'
  values?: KbRow | KbRow[]
  columns: string[]
  filters: Filter[]
  orders: OrderSpec[]
  limit: number | null
  count: 'exact' | null
  head: boolean
  onConflict: string | null
}

const createBuilder = (
  state: BuilderState,
  tables: Record<string, KbRow[]>,
  storageObjects: Record<string, string>,
  failInsertsOn: string[],
  uniqueIndexes: Record<string, string[][]>,
  genId: () => string,
): KbTableBuilder => {
  const tokens = () => parseSelect(state.columns.join(', '))

  const matches = (row: KbRow): boolean =>
    state.filters.every((filter) => {
      if (filter.kind === 'or') return matchesOr(row, filter.clauses)
      if (filter.column.includes('.')) {
        if (state.mode !== 'select') {
          throw new Error(`kbTestClient: path filter "${filter.column}" only valid on select`)
        }
        if (filter.kind !== 'eq') {
          throw new Error(`kbTestClient: only eq embed-path filters are declared`)
        }
        const [root, leaf] = filter.column.split('.')
        const children = relationChildren(state.table, root, row, tables)
        return children.some((child) => child[leaf] === filter.value)
      }
      return matchesFilter(row, filter)
    })

  const execute = (): KbResult<KbRow[]> => {
    const projectedRows = (rows: KbRow[]): KbRow[] =>
      state.columns.length > 0 ? rows.map((row) => projectRow(state.table, row, tokens(), tables)) : rows

    if (state.mode === 'insert' || state.mode === 'upsert') {
      if (failInsertsOn.includes(state.table)) {
        return { data: null, error: { message: `seeded insert failure on ${state.table}` } }
      }

      const incoming: KbRow[] = (Array.isArray(state.values) ? state.values : [state.values ?? {}]).map((value) => ({
        ...value,
        ...(value.id == null ? { id: genId() } : {}),
      }))

      if (state.mode === 'upsert' && state.onConflict) {
        // onConflict targeting: the column set must be a declared unique index —
        // PostgREST relies on a real constraint, so an undeclared one is a loud error.
        const indexColumns = state.onConflict.split(',').map((column) => column.trim())
        const declared = (uniqueIndexes[state.table] ?? []).some(
          (columns) =>
            columns.length === indexColumns.length && columns.every((column, index) => column === indexColumns[index]),
        )
        if (!declared) {
          throw new Error(`kbTestClient: undeclared unique index "${state.onConflict}" on ${state.table}`)
        }
        for (const row of incoming) {
          const isConflicting = (candidate: KbRow) =>
            candidate.deleted_at == null && indexColumns.every((column) => candidate[column] === row[column])
          tables[state.table] = (tables[state.table] ?? []).filter((candidate) => !isConflicting(candidate))
        }
      } else {
        for (const indexColumns of uniqueIndexes[state.table] ?? []) {
          for (const row of incoming) {
            const isConflicting = (candidate: KbRow) =>
              candidate.deleted_at == null && indexColumns.every((column) => candidate[column] === row[column])
            if ((tables[state.table] ?? []).some(isConflicting)) {
              if (state.mode === 'upsert') {
                tables[state.table] = (tables[state.table] ?? []).filter((candidate) => !isConflicting(candidate))
              } else {
                return {
                  data: null,
                  error: {
                    message: 'duplicate key value violates unique constraint',
                    code: '23505',
                    details: `Key (${indexColumns.join(',')}) already exists`,
                  },
                }
              }
            }
          }
        }
      }

      tables[state.table] = [...(tables[state.table] ?? []), ...incoming]
      return { data: state.columns.length > 0 ? projectedRows(incoming) : null, error: null }
    }

    if (state.mode === 'update') {
      const rows = [...(tables[state.table] ?? [])]
      const matched = rows.filter(matches)
      for (const row of matched) Object.assign(row, state.values ?? {})
      return { data: state.columns.length > 0 ? projectedRows(matched) : null, error: null }
    }

    if (state.mode === 'delete') {
      const rows = [...(tables[state.table] ?? [])]
      const matched = rows.filter(matches)
      tables[state.table] = rows.filter((row) => !matched.includes(row))
      return { data: state.columns.length > 0 ? projectedRows(matched) : null, error: null }
    }

    // select: !inner drops parents with no child rows, filters run on base-table rows.
    const kept = (tables[state.table] ?? []).filter((row) =>
      tokens().every((token) => {
        if (!('alias' in token) || token.mod !== 'inner') return true
        return relationChildren(state.table, token.alias, row, tables).length > 0
      }),
    )
    const filtered = kept.filter(matches)
    if (state.head) {
      return { data: null, count: state.count === 'exact' ? filtered.length : undefined, error: null }
    }
    const ordered = [...filtered]
    for (const order of [...state.orders].reverse()) {
      ordered.sort((left, right) => {
        const leftNull = left[order.column] == null
        const rightNull = right[order.column] == null
        if (leftNull && rightNull) return 0
        if (leftNull) return order.nullsFirst ? -1 : 1
        if (rightNull) return order.nullsFirst ? 1 : -1
        return order.ascending
          ? compareValues(left[order.column], right[order.column])
          : compareValues(right[order.column], left[order.column])
      })
    }
    const limited = state.limit != null ? ordered.slice(0, state.limit) : ordered
    return {
      data: state.columns.length > 0 ? limited.map((row) => projectRow(state.table, row, tokens(), tables)) : limited,
      count: state.count === 'exact' ? filtered.length : undefined,
      error: null,
    }
  }

  const builder: KbTableBuilder = {
    select: (columns, opts) => {
      state.columns.push(columns)
      if (opts?.count) state.count = opts.count
      if (opts?.head != null) state.head = opts.head
      return builder
    },
    eq: (column, value) => {
      state.filters.push({ kind: 'eq', column, value })
      return builder
    },
    in: (column, values) => {
      state.filters.push({ kind: 'in', column, values })
      return builder
    },
    is: (column, value) => {
      state.filters.push({ kind: 'is', column, value })
      return builder
    },
    or: (clauses) => {
      state.filters.push({ kind: 'or', clauses })
      return builder
    },
    lt: (column, value) => {
      state.filters.push({ kind: 'lt', column, value })
      return builder
    },
    gte: (column, value) => {
      state.filters.push({ kind: 'gte', column, value })
      return builder
    },
    lte: (column, value) => {
      state.filters.push({ kind: 'lte', column, value })
      return builder
    },
    order: (column, options) => {
      state.orders.push({
        column,
        ascending: options?.ascending ?? true,
        // Postgres defaults: NULLS LAST when ascending, NULLS FIRST when descending.
        nullsFirst: options?.nullsFirst ?? !(options?.ascending ?? true),
      })
      return builder
    },
    limit: (count) => {
      state.limit = count
      return builder
    },
    insert: (values) =>
      createBuilder({ ...state, mode: 'insert', values, columns: [], filters: [], orders: [], limit: null }, tables, storageObjects, failInsertsOn, uniqueIndexes, genId),
    update: (values) =>
      createBuilder({ ...state, mode: 'update', values, columns: [], filters: [], orders: [], limit: null }, tables, storageObjects, failInsertsOn, uniqueIndexes, genId),
    upsert: (values, opts) =>
      createBuilder(
        { ...state, mode: 'upsert', values, onConflict: opts?.onConflict ?? null, columns: [], filters: [], orders: [], limit: null },
        tables,
        storageObjects,
        failInsertsOn,
        uniqueIndexes,
        genId,
      ),
    delete: () =>
      createBuilder({ ...state, mode: 'delete', columns: [], filters: [], orders: [], limit: null }, tables, storageObjects, failInsertsOn, uniqueIndexes, genId),
    single: async () => {
      const { data, error } = execute()
      if (error) return { data: null, error }
      const rows = data ?? []
      return rows.length === 1 ? { data: rows[0], error: null } : pgrst116(rows.length > 1)
    },
    maybeSingle: async () => {
      const { data, error } = execute()
      if (error) return { data: null, error }
      const rows = data ?? []
      return rows.length > 1 ? pgrst116(true) : { data: rows[0] ?? null, error: null }
    },
    then: (onFulfilled, onRejected) => Promise.resolve(execute()).then(onFulfilled, onRejected),
  }

  return builder
}

export interface KbTestSeed {
  tables?: Record<string, KbRow[]>
  /** Partial (live-only) unique indexes: table → list of column sets. */
  uniqueIndexes?: Record<string, string[][]>
  currentUser?: string | null
  /** Tables whose inserts always fail — used to test compensating actions. */
  failInsertsOn?: string[]
  /** Seeded Postgres function handlers; an undeclared rpc name throws loudly. */
  rpcHandlers?: Record<string, (args?: Record<string, unknown>) => KbResult<unknown>>
  /** Seeded edge-function handlers; an undeclared function name throws loudly. */
  functions?: Record<string, (args?: { body?: unknown }) => { data: unknown; error: KbError | null }>
}

export interface KbTestClient extends KbClient {
  tables: Record<string, KbRow[]>
  storageObjects: Record<string, string>
}

export const createKbTestClient = (seed: KbTestSeed = {}): KbTestClient => {
  const tables: Record<string, KbRow[]> = Object.fromEntries(
    Object.entries(seed.tables ?? {}).map(([table, rows]) => [table, rows.map((row) => ({ ...row }))]),
  )
  const storageObjects: Record<string, string> = {}
  const failInsertsOn = seed.failInsertsOn ?? []
  const uniqueIndexes = seed.uniqueIndexes ?? {}
  let counter = 0
  const genId = () => {
    counter += 1
    return `gen-${counter}`
  }

  const storageBucket = (bucket: string): KbStorageBucket => ({
    upload: async (path, file, opts) => {
      storageObjects[`${bucket}/${path}`] = [
        `bytes:${file.size ?? 0}`,
        opts?.contentType ? `type:${opts.contentType}` : null,
        opts?.cacheControl ? `cache:${opts.cacheControl}` : null,
        opts?.upsert ? 'upsert:true' : null,
      ].filter(Boolean).join(';')
      return { data: { path }, error: null }
    },
    remove: async (paths) => {
      for (const path of paths) delete storageObjects[`${bucket}/${path}`]
      return { data: paths, error: null }
    },
    createSignedUrl: async (path) => {
      const key = `${bucket}/${path}`
      if (!(key in storageObjects)) {
        return { data: null, error: { message: 'Object not found' } }
      }
      return { data: { signedUrl: `http://test/signed/${bucket}/${path}` }, error: null }
    },
  })

  return {
    tables,
    storageObjects,
    from: (table: KbTable) =>
      createBuilder(
        { table, mode: 'select', columns: [], filters: [], orders: [], limit: null, count: null, head: false, onConflict: null },
        tables,
        storageObjects,
        failInsertsOn,
        uniqueIndexes,
        genId,
      ),
    storage: { from: storageBucket },
    currentUser: async () => seed.currentUser ?? null,
    rpc: async (fn, args) => {
      const handler = seed.rpcHandlers?.[fn]
      if (!handler) throw new Error(`kbTestClient: undeclared rpc "${fn}"`)
      return handler(args) as never
    },
    functions: {
      invoke: async (name, args) => {
        const handler = seed.functions?.[name]
        if (!handler) throw new Error(`kbTestClient: undeclared function "${name}"`)
        return handler(args) as never
      },
    },
  }
}