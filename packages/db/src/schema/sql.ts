import { type SQL, sql } from 'drizzle-orm'

export function oneOf(column: string, values: readonly string[]): SQL {
  return sql.raw(`${column} in (${values.map((v) => `'${v}'`).join(', ')})`)
}

export const schoolIsCurrent = sql`school_id = app_school_id()`
