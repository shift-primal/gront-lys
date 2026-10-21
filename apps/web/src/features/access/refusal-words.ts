import type { SchoolRefusal } from './school-fn'

// Typing for a feature's refusal words (issue 164): the codes a module's server functions can
// answer, read off their return types, so a new code without words fails to compile instead of
// showing the plain retry line.

// The `error` of every `{ ok: false }` answer the server functions in `Fns` can give.
export type RefusalOf<Fns> = {
  readonly [K in keyof Fns]: Fns[K] extends (
    ...args: never[]
  ) => Promise<infer A>
    ? A extends { readonly ok: false; readonly error: infer E extends string }
      ? E
      : never
    : never
}[keyof Fns]

// The refusals `schoolHandler` gives any school function, before its own handler runs; a page may
// word them, else they get its plain retry line.
export type SchoolWideRefusal = SchoolRefusal['error']

// Words for every own refusal of `Codes`, and optionally for the school wide ones.
export type RefusalWords<Codes extends string, Words = () => string> = Readonly<
  Record<Exclude<Codes, SchoolWideRefusal>, Words> &
    Partial<Record<SchoolWideRefusal, Words>>
>

// The words for `error` in `words`, or none for a code the map lacks (a refusal it never gets,
// or one from an older server during a deploy).
export function refusalWords<Words>(
  words: object,
  error: string,
): Words | undefined {
  return Object.hasOwn(words, error)
    ? (words as Readonly<Record<string, Words>>)[error]
    : undefined
}
