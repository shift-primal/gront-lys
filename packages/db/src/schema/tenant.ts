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
import { schoolIsCurrent, schoolIsOpen } from './sql.ts'

const tenantColumns = () => ({
  id: id(),
  schoolId: uuid('school_id').notNull(),
  ...standardColumns(),
})

type TenantColumns = ReturnType<typeof tenantColumns>

// The open school rule narrows every app policy, also a replaced one (spec 0002, AC-22).
const openSchoolPolicies = (name: string): PgPolicy[] => [
  pgPolicy(`${name}_app_open_insert`, {
    as: 'restrictive',
    for: 'insert',
    to: appRole,
    withCheck: schoolIsOpen,
  }),
  pgPolicy(`${name}_app_open_update`, {
    as: 'restrictive',
    for: 'update',
    to: appRole,
    using: schoolIsOpen,
    withCheck: schoolIsOpen,
  }),
  pgPolicy(`${name}_app_open_delete`, {
    as: 'restrictive',
    for: 'delete',
    to: appRole,
    using: schoolIsOpen,
  }),
]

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
    ...openSchoolPolicies(name),
    ...(options.extras?.(t) ?? []),
  ])
}
