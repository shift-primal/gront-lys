export type Result<T, E extends string> =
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
