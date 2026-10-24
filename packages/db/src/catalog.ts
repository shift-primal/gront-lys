import type { Queryable } from './client.ts'

export type CatalogTable = {
  readonly table: string
  readonly hasSchoolId: boolean
  readonly rlsEnabled: boolean
  readonly rlsForced: boolean
  readonly hasPolicy: boolean
  // Permissive only: a restrictive policy narrows access, it never grants it.
  readonly hasAppPolicy: boolean
  readonly appPolicyAlwaysTrue: boolean
  // Commands (`a` insert, `w` update, `d` delete) with a restrictive open school policy.
  readonly appOpenCommands: readonly string[]
  readonly restrictivePolicies: readonly string[]
  // Restrictive policies whose WITH CHECK is exactly `true`.
  readonly restrictiveCheckTrue: readonly string[]
  readonly hasSchoolScopeKey: boolean
  readonly hasTouchTrigger: boolean
  readonly appCanSelect: boolean
  // Table level grants (`SELECT`, `DELETE`, …) and the columns with their own UPDATE grant.
  readonly appPrivileges: readonly string[]
  readonly appUpdateColumns: readonly string[]
  // Columns with their own SELECT grant to the app role (the school log on `platform_event`).
  readonly appSelectColumns: readonly string[]
  readonly platformPrivileges: readonly string[]
  readonly platformUpdateColumns: readonly string[]
  // A `<table>_append_only` trigger that fires (enabled, not replica only) as BEFORE UPDATE FOR
  // EACH ROW (tgtype bits 1, 2 and 16).
  readonly hasAppendOnlyTrigger: boolean
}

// Account scoped or reference tables that may skip RLS, among them Better Auth's (spec 0006).
export const tablesWithoutRls: readonly string[] = [
  'user',
  'system_admin',
  'licence_class',
  'session',
  'auth_credential',
  'verification',
  'rate_limit',
  // Spec 0014: Better Auth's two factor rows and our pending email changes, global like `user`.
  'two_factor',
  'email_change',
]

// Global append only logs: the app inserts with no context set (Better Auth's hooks run before
// any), so an INSERT policy of `true` is allowed here, and only here. The app never updates or
// deletes a row.
export const appendOnlyLogTables: readonly string[] = ['account_event']

// Global tables that carry a `school_id` with no tenancy: they are not school owned, so the
// school table recipe does not apply (spec 0008). `email_delivery` holds no school data, and
// only the platform role reads it (spec 0009).
export const globalTablesWithSchoolId: readonly string[] = [
  'platform_event',
  'email_delivery',
]

// Global logs only the platform role writes (spec 0008, AC-15): the platform reads and inserts,
// never updates or deletes. The app role holds no table grant on them, only SELECT on the columns
// the school log shows (spec 0016, AC-7), never who in support acted.
export const platformLogTables: readonly string[] = ['platform_event']

export const platformLogAppColumns: readonly string[] = [
  'created_at',
  'id',
  'kind',
  'member_id',
  'school_id',
]

// Tables whose `<table>_append_only` trigger must exist: it binds every role, the owner included.
export const appendOnlyTriggerTables: readonly string[] = [
  'audit_event',
  'case_event',
  'change_notice',
  'class_authorisation_check',
  'member_event',
  'plan_event',
  'platform_event',
  'school_event',
]

// School tables the app role may delete from. Everything else is kept for the record.
// `member_invite`: accepting a link deletes it (spec 0008). The teacher card tables: the leader
// removes a health date or a competence typed by mistake (spec 0013), and a class authorisation
// still waiting for its first check (spec 0015); policies keep it leader only. `case_link`: only a
// `related` link, both ends visible (spec 0019, AC-9). `change_notice_entry`: a pending manual
// entry or dismissal (spec 0038, AC-8, AC-9); its guard refuses one on a sent letter.
export const tablesAppMayDelete: readonly string[] = [
  'case_link',
  'case_person',
  'change_notice_entry',
  'class_authorisation',
  'member_invite',
  'teacher_approval_period',
  'teacher_competence',
  'teacher_continuing_education',
  'teacher_profile',
]

// The timeline takes one kind of UPDATE, a redaction, and the trigger narrows it further.
const caseEventUpdateColumns: Readonly<Record<string, readonly string[]>> = {
  gront_lys_app: [
    'body',
    'reason',
    'redacted_at',
    'redacted_by_member_id',
    'redaction_reason',
  ],
  gront_lys_platform: [],
}

export function readCatalog(db: Queryable): Promise<CatalogTable[]> {
  return db
    .query<CatalogTable>(
      `select c.relname as "table",
         exists (select 1 from pg_attribute a where a.attrelid = c.oid
           and a.attname = 'school_id' and not a.attisdropped) as "hasSchoolId",
         c.relrowsecurity as "rlsEnabled",
         c.relforcerowsecurity as "rlsForced",
         exists (select 1 from pg_policy p where p.polrelid = c.oid) as "hasPolicy",
         exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polpermissive
           and 'gront_lys_app'::regrole = any (p.polroles)) as "hasAppPolicy",
         exists (select 1 from pg_policy p where p.polrelid = c.oid and p.polpermissive
           and ('gront_lys_app'::regrole = any (p.polroles) or 0::oid = any (p.polroles))
           and 'true' in (pg_get_expr(p.polqual, p.polrelid), pg_get_expr(p.polwithcheck, p.polrelid))
           and not (p.polcmd = 'a' and c.relname = any ($1::text[]))
         ) as "appPolicyAlwaysTrue",
         array(select p.polcmd::text from pg_policy p where p.polrelid = c.oid
           and not p.polpermissive
           and ('gront_lys_app'::regrole = any (p.polroles) or 0::oid = any (p.polroles))
           and (p.polcmd = 'a' or pg_get_expr(p.polqual, p.polrelid) like '%NOT app_school_is_closed()%')
           and (p.polcmd = 'd' or pg_get_expr(p.polwithcheck, p.polrelid) like '%NOT app_school_is_closed()%')
           order by 1) as "appOpenCommands",
         array(select p.polname::text from pg_policy p where p.polrelid = c.oid
           and not p.polpermissive order by 1) as "restrictivePolicies",
         array(select p.polname::text from pg_policy p where p.polrelid = c.oid
           and not p.polpermissive and pg_get_expr(p.polwithcheck, p.polrelid) = 'true'
           order by 1) as "restrictiveCheckTrue",
         exists (select 1 from pg_constraint k where k.conrelid = c.oid
           and k.contype in ('u', 'p')
           and (select array_agg(a.attname::text order by a.attname) from pg_attribute a
                where a.attrelid = c.oid and a.attnum = any (k.conkey)) = array['id', 'school_id']
         ) as "hasSchoolScopeKey",
         exists (select 1 from pg_trigger t where t.tgrelid = c.oid and not t.tgisinternal
           and t.tgfoid = 'app_touch_row'::regproc) as "hasTouchTrigger",
         has_table_privilege('gront_lys_app', c.oid, 'SELECT') as "appCanSelect",
         array(select distinct a.privilege_type::text from aclexplode(c.relacl) a
           where a.grantee = 'gront_lys_app'::regrole order by 1) as "appPrivileges",
         array(select distinct att.attname::text from pg_attribute att, aclexplode(att.attacl) a
           where att.attrelid = c.oid and a.grantee = 'gront_lys_app'::regrole
             and a.privilege_type = 'UPDATE' order by 1) as "appUpdateColumns",
         array(select distinct att.attname::text from pg_attribute att, aclexplode(att.attacl) a
           where att.attrelid = c.oid and a.grantee = 'gront_lys_app'::regrole
             and a.privilege_type = 'SELECT' order by 1) as "appSelectColumns",
         array(select distinct a.privilege_type::text from aclexplode(c.relacl) a
           where a.grantee = 'gront_lys_platform'::regrole order by 1) as "platformPrivileges",
         array(select distinct att.attname::text from pg_attribute att, aclexplode(att.attacl) a
           where att.attrelid = c.oid and a.grantee = 'gront_lys_platform'::regrole
             and a.privilege_type = 'UPDATE' order by 1) as "platformUpdateColumns",
         exists (select 1 from pg_trigger t join pg_proc f on f.oid = t.tgfoid
           where t.tgrelid = c.oid and not t.tgisinternal and t.tgenabled in ('O', 'A')
           and t.tgtype & 19 = 19
           and t.tgname = c.relname || '_append_only'
           and f.proname = c.relname || '_append_only'
           and f.pronamespace = 'public'::regnamespace) as "hasAppendOnlyTrigger"
       from pg_class c
       where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
       order by c.relname`,
      [appendOnlyLogTables],
    )
    .then((r) => r.rows)
}

const openCommands = [
  ['a', 'INSERT'],
  ['w', 'UPDATE'],
  ['d', 'DELETE'],
] as const

const visible = (table: string, commands: readonly string[]) =>
  commands.map((c) => `${table}_app_visible_${c}`)

// Required by name: `school` has no school_id, so its open school policies; and the case
// tables' visibility policies (spec 0004), without which every case is open to the school.
export const requiredRestrictivePolicies: Readonly<
  Record<string, readonly string[]>
> = {
  school: ['school_app_open_update', 'school_platform_open_update'],
  case_file: visible('case_file', ['select', 'update']),
  case_event: visible('case_event', ['delete', 'insert', 'select', 'update']),
  case_section: visible('case_section', [
    'delete',
    'insert',
    'select',
    'update',
  ]),
  case_person: visible('case_person', ['delete', 'select', 'update']),
  // Both ends visible, and DELETE only for a `related` link (spec 0019, AC-9).
  case_link: visible('case_link', ['delete', 'insert', 'select']),
}

// Restrictive UPDATE policies that need `WITH CHECK (true)`. Without it Postgres checks the new
// row against USING (`status <> 'closed'`), so closing a school fails (spec 0008, AC-14).
export const restrictivePoliciesCheckingTrue: Readonly<
  Record<string, readonly string[]>
> = {
  school: ['school_app_open_update', 'school_platform_open_update'],
}

const deletes = ['DELETE', 'TRUNCATE']

const schoolOwned = (t: CatalogTable) =>
  t.hasSchoolId && !globalTablesWithSchoolId.includes(t.table)

function grantProblems(t: CatalogTable): (string | false)[] {
  const schoolTable = schoolOwned(t) || t.table === 'school'
  const appDeletes = t.appPrivileges.some((p) => deletes.includes(p))
  const roles = [
    ['gront_lys_app', t.appPrivileges, t.appUpdateColumns],
    ['gront_lys_platform', t.platformPrivileges, t.platformUpdateColumns],
  ] as const
  return [
    schoolTable &&
      appDeletes &&
      !tablesAppMayDelete.includes(t.table) &&
      'gront_lys_app may DELETE, and the table is not in tablesAppMayDelete',
    appendOnlyLogTables.includes(t.table) &&
      (t.appPrivileges.some((p) => p === 'UPDATE' || deletes.includes(p)) ||
        t.appUpdateColumns.length > 0) &&
      'gront_lys_app may UPDATE or DELETE an append only log',
    appendOnlyTriggerTables.includes(t.table) &&
      !t.hasAppendOnlyTrigger &&
      `no ${t.table}_append_only trigger`,
    ...(platformLogTables.includes(t.table)
      ? [
          (t.appPrivileges.length > 0 || t.appUpdateColumns.length > 0) &&
            'gront_lys_app may touch a platform log',
          t.appSelectColumns.some((c) => !platformLogAppColumns.includes(c)) &&
            'gront_lys_app may read more of a platform log than the school log shows',
          (t.platformPrivileges.some(
            (p) => p === 'UPDATE' || deletes.includes(p),
          ) ||
            t.platformUpdateColumns.length > 0) &&
            'gront_lys_platform may UPDATE or DELETE a platform log',
        ]
      : []),
    ...(t.table === 'case_event'
      ? [
          ...roles.flatMap(([role, privileges, columns]) => {
            const allowed = caseEventUpdateColumns[role] ?? []
            return [
              privileges.some((p) => deletes.includes(p)) &&
                `${role} may DELETE`,
              (privileges.includes('UPDATE') ||
                columns.some((c) => !allowed.includes(c))) &&
                `${role} may UPDATE more than the redaction columns`,
            ]
          }),
        ]
      : []),
  ]
}

// Every table with a school_id must carry the full tenancy recipe (see schoolTable). Any other
// table is either on the list above or protected by its own forced RLS and policies.
function tableProblems(t: CatalogTable): (string | false)[] {
  const alwaysTrue =
    t.appPolicyAlwaysTrue &&
    'a policy lets gront_lys_app through with a condition of true'
  const missingByName = (requiredRestrictivePolicies[t.table] ?? [])
    .filter((name) => !t.restrictivePolicies.includes(name))
    .map((name) => `no restrictive policy ${name}`)
  const missingCheckTrue = (restrictivePoliciesCheckingTrue[t.table] ?? [])
    .filter(
      (name) =>
        t.restrictivePolicies.includes(name) &&
        !t.restrictiveCheckTrue.includes(name),
    )
    .map((name) => `restrictive policy ${name} lacks WITH CHECK (true)`)
  if (schoolOwned(t)) {
    return [
      !t.rlsEnabled && 'RLS is not enabled',
      !t.rlsForced && 'RLS is not forced',
      !t.hasAppPolicy && 'no policy for gront_lys_app',
      alwaysTrue,
      ...openCommands.map(
        ([cmd, label]) =>
          !t.appOpenCommands.includes(cmd) &&
          `no restrictive open school policy for ${label}`,
      ),
      ...missingByName,
      ...missingCheckTrue,
      !t.hasSchoolScopeKey && 'no unique (school_id, id) key',
      !t.hasTouchTrigger && 'no app_touch_row trigger',
      !t.appCanSelect && 'gront_lys_app has no SELECT grant',
    ]
  }
  if (!t.rlsEnabled) {
    return tablesWithoutRls.includes(t.table)
      ? []
      : ['has no RLS and is not on the list of tables allowed to skip it']
  }
  return [
    !t.rlsForced && 'RLS is not forced',
    !t.hasPolicy && 'RLS is enabled but has no policy',
    alwaysTrue,
    ...missingByName,
    ...missingCheckTrue,
  ]
}

export function catalogProblems(tables: readonly CatalogTable[]): string[] {
  return tables.flatMap((t) =>
    [...tableProblems(t), ...grantProblems(t)]
      .filter((p): p is string => typeof p === 'string')
      .map((p) => `${t.table}: ${p}`),
  )
}

export type CatalogFunction = {
  readonly name: string
  readonly ownerBypassesRls: boolean
  readonly hasSearchPath: boolean
  readonly publicCanExecute: boolean
}

export function readDefinerFunctions(
  db: Queryable,
): Promise<CatalogFunction[]> {
  return db
    .query<CatalogFunction>(
      `select p.proname as "name",
         r.rolbypassrls or r.rolsuper as "ownerBypassesRls",
         exists (select 1 from unnest(p.proconfig) cfg where cfg like 'search_path=%') as "hasSearchPath",
         exists (select 1 from aclexplode(coalesce(p.proacl, acldefault('f', p.proowner))) a
           where a.grantee = 0 and a.privilege_type = 'EXECUTE') as "publicCanExecute"
       from pg_proc p join pg_roles r on r.oid = p.proowner
       where p.pronamespace = 'public'::regnamespace and p.prosecdef
       order by p.proname`,
    )
    .then((r) => r.rows)
}

// A SECURITY DEFINER function sees rows only through its owner. An owner under RLS sees none
// through forced RLS, so a policy asking "is there no active leader" or "is it closed" fails open.
export function definerFunctionProblems(
  functions: readonly CatalogFunction[],
): string[] {
  return functions.flatMap((f) =>
    [
      !f.ownerBypassesRls &&
        'SECURITY DEFINER, but its owner cannot bypass RLS',
      !f.hasSearchPath && 'SECURITY DEFINER without a pinned search_path',
      f.publicCanExecute && 'SECURITY DEFINER and executable by PUBLIC',
    ]
      .filter((p): p is string => typeof p === 'string')
      .map((p) => `${f.name}(): ${p}`),
  )
}

// `prune_audit_log` deletes from the logs and old change notices as their owner, so the triggers' owner rule holds
// only while the function's owner owns every one of them (spec 0016, AC-8).
export async function pruneOwnerProblems(db: Queryable): Promise<string[]> {
  const { rows } = await db.query<{ table: string }>(
    `select c.relname as "table" from pg_class c
       where c.relnamespace = 'public'::regnamespace
         and c.relname = any (array['member_event', 'school_event', 'audit_event', 'platform_event', 'change_notice', 'change_notice_entry'])
         and c.relowner <> (select p.proowner from pg_proc p
           where p.proname = 'prune_audit_log' and p.pronamespace = 'public'::regnamespace)
       order by 1`,
  )
  const found = await db.query(
    `select 1 from pg_proc p where p.proname = 'prune_audit_log' and p.pronamespace = 'public'::regnamespace`,
  )
  if (found.rowCount === 0) return ['prune_audit_log() is missing']
  return rows.map(
    (r) => `prune_audit_log(): not owned by the owner of ${r.table}`,
  )
}
