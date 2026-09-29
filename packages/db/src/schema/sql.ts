import { type SQL, sql } from 'drizzle-orm'

export function oneOf(column: string, values: readonly string[]): SQL {
  return sql.raw(`${column} in (${values.map((v) => `'${v}'`).join(', ')})`)
}

export const schoolIsCurrent = sql`school_id = app_school_id()`

// Restrictive: the app role never writes a closed school's rows, whatever path set the context.
export const schoolIsOpen = sql`not app_school_is_closed()`
