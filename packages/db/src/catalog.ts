import type pg from 'pg'

export type CatalogTable = {
  readonly table: string
  readonly hasSchoolId: boolean
  readonly rlsEnabled: boolean
  readonly rlsForced: boolean
  readonly hasAppPolicy: boolean
  readonly hasSchoolScopeKey: boolean
  readonly hasTouchTrigger: boolean
  readonly appCanSelect: boolean
}

// Account scoped or reference tables that may skip RLS. #7 adds session, account and verification.
export const tablesWithoutRls: readonly string[] = [
  'user',
  'system_admin',
  'licence_class',
]

export function readCatalog(pool: pg.Pool): Promise<CatalogTable[]> {
  return pool
    .query<CatalogTable>(
      `select c.relname as "table",
         exists (select 1 from pg_attribute a where a.attrelid = c.oid
           and a.attname = 'school_id' and not a.attisdropped) as "hasSchoolId",
         c.relrowsecurity as "rlsEnabled",
         c.relforcerowsecurity as "rlsForced",
         exists (select 1 from pg_policy p where p.polrelid = c.oid
           and 'gront_lys_app'::regrole = any (p.polroles)) as "hasAppPolicy",
         exists (select 1 from pg_constraint k where k.conrelid = c.oid
           and k.contype in ('u', 'p')
           and (select array_agg(a.attname::text order by a.attname) from pg_attribute a
                where a.attrelid = c.oid and a.attnum = any (k.conkey)) = array['id', 'school_id']
         ) as "hasSchoolScopeKey",
         exists (select 1 from pg_trigger t where t.tgrelid = c.oid and not t.tgisinternal
           and t.tgfoid = 'app_touch_row'::regproc) as "hasTouchTrigger",
         has_table_privilege('gront_lys_app', c.oid, 'SELECT') as "appCanSelect"
       from pg_class c
       where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
       order by c.relname`,
    )
    .then((r) => r.rows)
}

// Every table with a school_id must carry the full tenancy recipe (see schoolTable).
export function catalogProblems(tables: readonly CatalogTable[]): string[] {
  return tables.flatMap((t) => {
    if (!t.hasSchoolId) {
      return t.rlsEnabled || tablesWithoutRls.includes(t.table)
        ? []
        : [
            `${t.table}: has no RLS and is not on the list of tables allowed to skip it`,
          ]
    }
    return [
      !t.rlsEnabled && 'RLS is not enabled',
      !t.rlsForced && 'RLS is not forced',
      !t.hasAppPolicy && 'no policy for gront_lys_app',
      !t.hasSchoolScopeKey && 'no unique (school_id, id) key',
      !t.hasTouchTrigger && 'no app_touch_row trigger',
      !t.appCanSelect && 'gront_lys_app has no SELECT grant',
    ]
      .filter((p): p is string => typeof p === 'string')
      .map((p) => `${t.table}: ${p}`)
  })
}
