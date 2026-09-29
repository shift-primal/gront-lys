import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { catalogProblems, readCatalog } from '../src/catalog.ts'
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
    return readCatalog(client as unknown as pg.Pool).then((tables) =>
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
        'create trigger probe_full_touch before update on probe_full for each row execute function app_touch_row()',
      )
      await client.query('grant select on probe_full to gront_lys_app')
      return problemsOf(client, 'probe_full')
    })

    expect(problems).toEqual([])
  })

  it('gives the app role no DELETE or TRUNCATE on any school table (spec invariant: members are never hard deleted)', async () => {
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
    expect(rows.filter((r) => r.canDelete)).toEqual([])
  })
})
