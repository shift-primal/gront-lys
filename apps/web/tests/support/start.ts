// Stands in for `@tanstack/react-start` outside the Start runtime, which needs the compiler and a
// request context. The chain keeps its validator and handler, and calling the function runs
// both in order, as the server does once the call arrives. Use it as
// `vi.mock('@tanstack/react-start', () => import('<path>/support/start.ts'))`.

type Schema = { readonly parse: (data: unknown) => unknown }
type Handler = (ctx: { data: unknown }) => unknown

export function createServerFn(_options?: unknown) {
  let validate: (data: unknown) => unknown = (data) => data
  const builder = {
    validator(schema: Schema) {
      validate = (data) => schema.parse(data)
      return builder
    },
    handler(fn: Handler) {
      return async ({ data }: { data: unknown }) => fn({ data: validate(data) })
    },
  }
  return builder
}
