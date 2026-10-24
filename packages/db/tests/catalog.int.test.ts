import { redactableKinds } from '@gront-lys/core/cases'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  catalogProblems,
  definerFunctionProblems,
  pruneOwnerProblems,
  readCatalog,
  readDefinerFunctions,
} from '../src/catalog.ts'
import { connectTestDbs, type TestDbs, testEnv } from './support/test-db.ts'

describe.skipIf(!testEnv)('tenancy catalog guard (AC-10)', () => {
  let dbs: TestDbs

  beforeAll(() => {
    dbs = connectTestDbs()
  })

  afterAll(async () => {
    await dbs?.end()
  })

  // Runs `fn` inside a transaction that is always rolled back, so probe tables never persist.
  async function inRolledBackTransaction<T>(
    fn: (client: pg.PoolClient) => Promise<T>,
  ): Promise<T> {
    const client = await dbs.owner.connect()
    try {
      await client.query('begin')
      return await fn(client)
    } finally {
      await client.query('rollback')
      client.release()
    }
  }

  function problemsOf(client: pg.PoolClient, prefix: string) {
    return readCatalog(client).then((tables) =>
      catalogProblems(tables).filter((p) => p.startsWith(prefix)),
    )
  }

  it('finds every table with school_id fully protected', async () => {
    const tables = await readCatalog(dbs.owner)

    expect(tables.filter((t) => t.hasSchoolId).map((t) => t.table)).toContain(
      'member',
    )
    expect(catalogProblems(tables)).toEqual([])
  })

  it('finds every SECURITY DEFINER function owned by a role that bypasses RLS, pinned and closed to PUBLIC', async () => {
    const functions = await readDefinerFunctions(dbs.owner)

    expect(functions.map((f) => f.name)).toEqual(
      expect.arrayContaining([
        'app_school_is_closed',
        'school_has_active_faglig_leder',
        // Spec 0020, AC-9: which decisions of a meeting already have their follow up.
        'app_decision_linked',
      ]),
    )
    expect(definerFunctionProblems(functions)).toEqual([])
  })

  it('catches a real SECURITY DEFINER function left open to PUBLIC without a search_path', async () => {
    const problems = await inRolledBackTransaction(async (client) => {
      await client.query(
        'create function probe_definer() returns boolean language sql stable security definer as $$ select true $$',
      )
      return definerFunctionProblems(await readDefinerFunctions(client)).filter(
        (p) => p.startsWith('probe_'),
      )
    })

    expect(problems).toEqual([
      'probe_definer(): SECURITY DEFINER without a pinned search_path',
      'probe_definer(): SECURITY DEFINER and executable by PUBLIC',
    ])
  })

  it('catches a real table with school_id that skips every piece of the recipe', async () => {
    const problems = await inRolledBackTransaction(async (client) => {
      await client.query(
        'create table probe_bare (id uuid primary key, school_id uuid not null)',
      )
      await client.query('create table probe_open (id uuid primary key)')
      return problemsOf(client, 'probe_')
    })

    expect(problems).toEqual([
      'probe_bare: RLS is not enabled',
      'probe_bare: RLS is not forced',
      'probe_bare: no policy for gront_lys_app',
      'probe_bare: no restrictive open school policy for INSERT',
      'probe_bare: no restrictive open school policy for UPDATE',
      'probe_bare: no restrictive open school policy for DELETE',
      'probe_bare: no unique (school_id, id) key',
      'probe_bare: no app_touch_row trigger',
      'probe_bare: gront_lys_app has no SELECT grant',
      'probe_open: has no RLS and is not on the list of tables allowed to skip it',
    ])
  })

  it('passes a real table built with the full recipe', async () => {
    const problems = await inRolledBackTransaction(async (client) => {
      await client.query(
        `create table probe_full (
           id uuid primary key,
           school_id uuid not null,
           version integer not null default 1,
           updated_at timestamptz not null default now(),
           constraint probe_full_school_scope_key unique (school_id, id)
         )`,
      )
      await client.query('alter table probe_full enable row level security')
      await client.query('alter table probe_full force row level security')
      await client.query(
        'create policy probe_full_app_all on probe_full for all to gront_lys_app using (school_id = app_school_id())',
      )
      await client.query(
        'create policy probe_full_app_open_insert on probe_full as restrictive for insert to gront_lys_app with check (not app_school_is_closed())',
      )
      await client.query(
        'create policy probe_full_app_open_update on probe_full as restrictive for update to gront_lys_app using (not app_school_is_closed()) with check (not app_school_is_closed())',
      )
      await client.query(
        'create policy probe_full_app_open_delete on probe_full as restrictive for delete to gront_lys_app using (not app_school_is_closed())',
      )
      await client.query(
        'create trigger probe_full_touch before update on probe_full for each row execute function app_touch_row()',
      )
      await client.query('grant select on probe_full to gront_lys_app')
      return problemsOf(client, 'probe_full')
    })

    expect(problems).toEqual([])
  })

  it('catches a table whose only app policy is permissive, or whose restrictive one checks something else', async () => {
    const problems = await inRolledBackTransaction(async (client) => {
      await client.query(
        'create table probe_half (id uuid primary key, school_id uuid not null)',
      )
      await client.query('alter table probe_half enable row level security')
      await client.query(
        'create policy probe_half_app_all on probe_half for all to gront_lys_app using (school_id = app_school_id())',
      )
      await client.query(
        'create policy probe_half_open_insert on probe_half as restrictive for insert to gront_lys_app with check (not app_school_is_closed())',
      )
      await client.query(
        'create policy probe_half_other_update on probe_half as restrictive for update to gront_lys_app using (school_id is not null) with check (school_id is not null)',
      )
      return problemsOf(client, 'probe_half').then((all) =>
        all.filter((p) => p.includes('open school')),
      )
    })

    expect(problems).toEqual([
      'probe_half: no restrictive open school policy for UPDATE',
      'probe_half: no restrictive open school policy for DELETE',
    ])
  })

  it('catches loose RLS on a table without school_id, and any policy that lets the app role through with true', async () => {
    const problems = await inRolledBackTransaction(async (client) => {
      for (const table of ['probe_loose', 'probe_public', 'probe_true']) {
        await client.query(`create table ${table} (id uuid primary key)`)
        await client.query(`alter table ${table} enable row level security`)
      }
      for (const table of ['probe_public', 'probe_true']) {
        await client.query(`alter table ${table} force row level security`)
      }
      await client.query(
        'create policy probe_public_insert on probe_public for insert with check (true)',
      )
      await client.query(
        'create policy probe_true_app_read on probe_true for select to gront_lys_app using (true)',
      )
      return problemsOf(client, 'probe_')
    })

    expect(problems).toEqual([
      'probe_loose: RLS is not forced',
      'probe_loose: RLS is enabled but has no policy',
      'probe_public: a policy lets gront_lys_app through with a condition of true',
      'probe_true: a policy lets gront_lys_app through with a condition of true',
    ])
  })

  it('catches a school open policy that lost its WITH CHECK (true), as the dev branch once did (spec 0008, AC-14)', async () => {
    const problems = await inRolledBackTransaction(async (client) => {
      await client.query('drop policy school_platform_open_update on school')
      await client.query(
        `create policy school_platform_open_update on school as restrictive for update to gront_lys_platform using (status <> 'closed')`,
      )
      return problemsOf(client, 'school:')
    })

    expect(problems).toEqual([
      'school: restrictive policy school_platform_open_update lacks WITH CHECK (true)',
    ])
  })

  it('allows an insert policy of true on account_event only, and catches the app gaining UPDATE or DELETE on it (spec 0006)', async () => {
    const problems = await inRolledBackTransaction(async (client) => {
      await client.query(
        'grant update (ip_address) on account_event to gront_lys_app',
      )
      await client.query(
        'create policy account_event_probe_read on account_event for select to gront_lys_app using (true)',
      )
      return problemsOf(client, 'account_event')
    })

    expect(problems).toEqual([
      'account_event: a policy lets gront_lys_app through with a condition of true',
      'account_event: gront_lys_app may UPDATE or DELETE an append only log',
    ])
  })

  it('catches the timeline losing its trigger or gaining a DELETE or a wider UPDATE (AC-7)', async () => {
    const problems = await inRolledBackTransaction(async (client) => {
      await client.query('drop trigger case_event_append_only on case_event')
      await client.query('grant delete on case_event to gront_lys_platform')
      await client.query('grant update (kind) on case_event to gront_lys_app')
      return problemsOf(client, 'case_event')
    })

    expect(problems).toEqual([
      'case_event: no case_event_append_only trigger',
      'case_event: gront_lys_app may UPDATE more than the redaction columns',
      'case_event: gront_lys_platform may DELETE',
    ])
  })

  it('catches a case table losing a visibility policy, and app_case_visible opened to PUBLIC (spec 0004, AC-16)', async () => {
    const { tables, functions } = await inRolledBackTransaction(
      async (client) => {
        await client.query(
          'drop policy case_person_app_visible_select on case_person',
        )
        await client.query(
          'drop policy case_file_app_visible_update on case_file',
        )
        await client.query(
          'grant execute on function app_case_visible(uuid, uuid, text, text) to public',
        )
        return {
          tables: await problemsOf(client, 'case_'),
          functions: definerFunctionProblems(
            await readDefinerFunctions(client),
          ),
        }
      },
    )

    expect(tables).toEqual([
      'case_file: no restrictive policy case_file_app_visible_update',
      'case_person: no restrictive policy case_person_app_visible_select',
    ])
    expect(functions).toEqual([
      'app_case_visible(): SECURITY DEFINER and executable by PUBLIC',
    ])
  })

  it('catches a school table outside tablesAppMayDelete that grants DELETE to the app role (AC-7, AC-13)', async () => {
    const problems = await inRolledBackTransaction(async (client) => {
      await client.query('grant delete on member to gront_lys_app')
      return problemsOf(client, 'member')
    })

    expect(problems).toEqual([
      'member: gront_lys_app may DELETE, and the table is not in tablesAppMayDelete',
    ])
  })

  // Pins what the app role reaches today. `user` is full because Better Auth runs on this role
  // (spec 0002); narrowing it is a spec decision for #7, and this test makes that change visible.
  it('gives the app role exactly these privileges, and nothing on any other table', async () => {
    const { rows } = await dbs.owner.query<{
      table: string
      privileges: string[]
    }>(
      `select c.relname as "table",
         array(
           select p from unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) as p
           where has_table_privilege('gront_lys_app', c.oid, p)
              or (p in ('SELECT', 'INSERT', 'UPDATE', 'REFERENCES')
                  and has_any_column_privilege('gront_lys_app', c.oid, p))
           order by p
         ) as privileges
       from pg_class c
       where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'v')
       order by c.relname`,
    )

    const reachable = Object.fromEntries(
      rows
        .filter((r) => r.privileges.length > 0)
        .map((r) => [r.table, r.privileges]),
    )
    const all = ['DELETE', 'INSERT', 'SELECT', 'UPDATE']
    expect(reachable).toEqual({
      account_event: ['INSERT', 'SELECT'],
      // Append only: members record their own reads, the leader reads them (spec 0016).
      audit_event: ['INSERT', 'SELECT'],
      auth_credential: all,
      case_counter: ['INSERT', 'SELECT', 'UPDATE'],
      case_event: ['INSERT', 'SELECT', 'UPDATE'],
      case_file: ['INSERT', 'SELECT', 'UPDATE'],
      // Never updated; only a related link is deleted, both ends visible (spec 0019).
      case_link: ['DELETE', 'INSERT', 'SELECT'],
      case_person: ['DELETE', 'INSERT', 'SELECT'],
      case_section: ['INSERT', 'SELECT', 'UPDATE'],
      // Append only letters; a pending entry is attached (notice_id only) or deleted (spec 0038).
      change_notice: ['INSERT', 'SELECT'],
      change_notice_entry: all,
      // The leader ends an authorisation, or deletes one still waiting; checks are only inserted
      // (spec 0015).
      class_authorisation: all,
      class_authorisation_check: ['INSERT', 'SELECT'],
      // A removed class is never deleted; only three columns change (spec 0011).
      class_offered: ['INSERT', 'SELECT', 'UPDATE'],
      deputy_area_assignment: ['INSERT', 'SELECT', 'UPDATE'],
      // A pending email change of the signed in account (spec 0014).
      email_change: all,
      // Insert in the first state; the faglig leder reads the school's invite emails (spec 0010).
      // The worker moves rows on, on the platform role (spec 0009).
      email_delivery: ['INSERT', 'SELECT'],
      licence_class: ['SELECT'],
      member: ['INSERT', 'SELECT', 'UPDATE'],
      // Append only, leader policies (spec 0010).
      member_event: ['INSERT', 'SELECT'],
      // Accepting a link deletes it (spec 0008); the faglig leder writes invites (spec 0010).
      member_invite: all,
      // The annual plan (spec 0025, AC-17): never deleted; a line never changes its teacher, an
      // execution only its withdrawal and confirm, and the history only through
      // app_redact_plan_event.
      annual_plan: ['INSERT', 'SELECT', 'UPDATE'],
      plan_event: ['INSERT', 'SELECT'],
      plan_execution: ['INSERT', 'SELECT', 'UPDATE'],
      plan_line: ['INSERT', 'SELECT', 'UPDATE'],
      // Five columns for the school log, never `actor_user_id` (spec 0016, AC-7).
      platform_event: ['SELECT'],
      rate_limit: all,
      school: ['SELECT', 'UPDATE'],
      // Append only, leader policies (spec 0011).
      school_event: ['INSERT', 'SELECT'],
      session: all,
      // The leader writes and deletes; the person reads, and updates their own mobile (spec 0013).
      teacher_approval_period: all,
      teacher_competence: all,
      teacher_continuing_education: all,
      teacher_profile: all,
      // Better Auth's two factor row (spec 0014).
      two_factor: all,
      user: all,
      verification: all,
    })
  })

  it('gives the app role DELETE or TRUNCATE on no school table but case_link, case_person, a pending change notice entry, member_invite, a waiting class authorisation and the teacher card, approval period and etterutdanning included (members are never hard deleted)', async () => {
    const { rows } = await dbs.owner.query<{
      table: string
      canDelete: boolean
    }>(
      `select c.relname as "table",
         has_table_privilege('gront_lys_app', c.oid, 'DELETE, TRUNCATE') as "canDelete"
       from pg_class c
       where c.relnamespace = 'public'::regnamespace and c.relkind = 'r'
         and (c.relname = 'school' or exists (
           select 1 from pg_attribute a
           where a.attrelid = c.oid and a.attname = 'school_id' and not a.attisdropped))
       order by c.relname`,
    )

    expect(rows.map((r) => r.table)).toEqual(
      expect.arrayContaining(['member', 'school']),
    )
    expect(rows.filter((r) => r.canDelete).map((r) => r.table)).toEqual([
      'case_link',
      'case_person',
      'change_notice_entry',
      'class_authorisation',
      'member_invite',
      'teacher_approval_period',
      'teacher_competence',
      'teacher_continuing_education',
      'teacher_profile',
    ])
  })

  // The trigger is hand written SQL, so `db:generate` never updates its list (spec 0003).
  it('lists the same free text kinds in the append only trigger, the redaction check and redactableKinds', async () => {
    const { rows } = await dbs.owner.query<{ fn: string; check: string }>(
      `select pg_get_functiondef('case_event_append_only'::regproc) as fn,
         (select pg_get_constraintdef(oid) from pg_constraint
          where conname = 'case_event_redaction_complete') as "check"`,
    )
    const kindsIn = (text: string | undefined) => {
      const list = /kind\s*(?:IN\s*\(|=\s*ANY\s*\(\(?ARRAY\[)([^)\]]*)/i.exec(
        text ?? '',
      )?.[1]
      return [...(list ?? '').matchAll(/'([a-z_]+)'/g)].map((k) => k[1]).sort()
    }
    const expected = [...redactableKinds].sort()

    expect(kindsIn(rows[0]?.fn)).toEqual(expected)
    expect(kindsIn(rows[0]?.check)).toEqual(expected)
  })

  // Spec 0016, AC-7 and AC-8.
  it('finds prune_audit_log owned by the owner of the four logs', async () => {
    expect(await pruneOwnerProblems(dbs.owner)).toEqual([])
  })

  it('catches a grant of the platform log column that names the admin', async () => {
    const problems = await inRolledBackTransaction(async (client) => {
      await client.query(
        'grant select (actor_user_id) on platform_event to gront_lys_app',
      )
      return problemsOf(client, 'platform_event')
    })

    expect(problems).toEqual([
      'platform_event: gront_lys_app may read more of a platform log than the school log shows',
    ])
  })

  it('catches a missing audit_event append only trigger', async () => {
    const problems = await inRolledBackTransaction(async (client) => {
      await client.query('drop trigger audit_event_append_only on audit_event')
      return problemsOf(client, 'audit_event')
    })

    expect(problems).toEqual([
      'audit_event: no audit_event_append_only trigger',
    ])
  })
})
