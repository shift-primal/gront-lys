export type ConstraintError = {
  readonly kind: 'conflict' | 'invalid_reference' | 'check_failed'
  readonly constraint: string
}

const kinds: Record<string, ConstraintError['kind']> = {
  '23505': 'conflict',
  '23503': 'invalid_reference',
  '23514': 'check_failed',
}

type PgError = { code: string; constraint?: string }

function isPgError(value: unknown): value is PgError {
  return (
    typeof value === 'object' &&
    value !== null &&
    typeof (value as { code?: unknown }).code === 'string'
  )
}

// Drizzle wraps driver errors in DrizzleQueryError, so the pg error sits on `cause`.
function findPgError(error: unknown): PgError | undefined {
  for (let e = error; e; e = (e as { cause?: unknown }).cause) {
    if (isPgError(e)) return e
    if (typeof e !== 'object') return undefined
  }
  return undefined
}

// Callers turn `constraint` into their own typed error, e.g. member_one_faglig_leder → faglig_leder_taken.
export function mapConstraintError(error: unknown): ConstraintError {
  const pgError = findPgError(error)
  const kind = pgError && kinds[pgError.code]
  if (!pgError || !kind) throw error
  return { kind, constraint: pgError.constraint ?? '' }
}
