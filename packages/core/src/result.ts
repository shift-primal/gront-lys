// An expected failure is a string code, made with `err`. `E` stays open for the rare refusal
// that carries data, such as `updateCase`'s `stale` answer with the current case.
export type Result<T, E> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E }

export function ok<T>(value: T): { readonly ok: true; readonly value: T }
export function ok(): { readonly ok: true; readonly value: undefined }
export function ok<T>(value?: T) {
  return { ok: true, value } as const
}

export function err<E extends string>(
  error: E,
): { readonly ok: false; readonly error: E } {
  return { ok: false, error }
}
