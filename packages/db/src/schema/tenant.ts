import type { BuildExtraConfigColumns } from 'drizzle-orm'
import {
  foreignKey,
  type PgColumnBuilderBase,
  type PgPolicy,
  type PgTableExtraConfigValue,
  pgPolicy,
  pgTable,
  unique,
  uuid,
} from 'drizzle-orm/pg-core'
import { id, standardColumns } from './columns.ts'
import { appRole } from './roles.ts'
import { school } from './school.ts'
import { schoolIsCurrent } from './sql.ts'

const tenantColumns = () => ({
  id: id(),
  schoolId: uuid('school_id').notNull(),
  ...standardColumns(),
})

type TenantColumns = ReturnType<typeof tenantColumns>

// Every school owned table is declared with this. The touch trigger, FORCE RLS and the
// grants are SQL in the migration; the catalog test fails CI when one is missing.
export function schoolTable<
  TName extends string,
  TColumns extends Record<string, PgColumnBuilderBase>,
>(
  name: TName,
  columns: TColumns,
  options: {
    extras?: (
      t: BuildExtraConfigColumns<TName, TenantColumns & TColumns, 'pg'>,
    ) => PgTableExtraConfigValue[]
    // Replaces the default app policy (`school_id = app_school_id()` for every command).
    appPolicies?: PgPolicy[]
  } = {},
) {
  return pgTable(name, { ...tenantColumns(), ...columns }, (t) => [
    unique(`${name}_school_scope_key`).on(t.schoolId, t.id),
    foreignKey({
      name: `${name}_school_fk`,
      columns: [t.schoolId],
      foreignColumns: [school.id],
    }).onDelete('restrict'),
    ...(options.appPolicies ?? [
      pgPolicy(`${name}_app_all`, {
        for: 'all',
        to: appRole,
        using: schoolIsCurrent,
        withCheck: schoolIsCurrent,
      }),
    ]),
    ...(options.extras?.(t) ?? []),
  ])
}
