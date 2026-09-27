// The binding layer (plan §3.4): turns (keys, fetch) and (mutations, invalidates)
// records into react-query hooks with zero per-hook boilerplate. Key factories and
// invalidation factories live in the concept modules; this file only wires react-query.
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query'

export const enabledWhen = (...values: unknown[]): boolean => values.every(Boolean)

type BoundKeyFactory = (organisationId: string | null, id: string | null) => readonly unknown[]
type BoundFetch = (organisationId: string, id: string) => Promise<unknown>
type BoundMutation = (input: never) => Promise<unknown>
type BoundInvalidation = (input: never) => readonly (readonly unknown[])[]

export function bindQuery<
  Variant extends PropertyKey,
  Keys extends Record<Variant, BoundKeyFactory>,
  Fetches extends Record<Variant, BoundFetch>,
>(module: { keys: Keys; fetch: Fetches }, variant: Variant) {
  type Data = Awaited<ReturnType<Fetches[Variant]>>
  return (organisationId: string | null, id: string | null, enabled = true) =>
    useQuery<Data, Error>({
      queryKey: module.keys[variant](organisationId, id),
      queryFn: () => module.fetch[variant](organisationId ?? '', id ?? '') as Promise<Data>,
      enabled: enabledWhen(organisationId, id, enabled),
    })
}

export function bindMutation<
  Name extends PropertyKey,
  Mutations extends Record<Name, BoundMutation>,
  Invalidates extends Record<Name, BoundInvalidation>,
>(module: { mutations: Mutations; invalidates: Invalidates }, name: Name) {
  type Input = Parameters<Mutations[Name]>[0]
  type Data = Awaited<ReturnType<Mutations[Name]>>
  return () => {
    const queryClient = useQueryClient()
    return useMutation<Data, Error, Input>({
      mutationFn: module.mutations[name] as unknown as (input: Input) => Promise<Data>,
      onSuccess: async (_result: Data, input: Input) => {
        const invalidate = module.invalidates[name] as unknown as (
          input: Input,
        ) => readonly (readonly unknown[])[]
        for (const queryKey of invalidate(input)) {
          await queryClient.invalidateQueries({ queryKey })
        }
      },
    })
  }
}
