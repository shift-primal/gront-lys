import { isValidOrgNumber, isValidSlug } from '@gront-lys/core/tenancy'
import type pg from 'pg'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { mapConstraintError } from '../../src/errors.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  sqlState,
  type TestDbs,
  testEnv,
} from '../support/test-db.ts'

describe.skipIf(!testEnv)('school constraints', () => {
  let dbs: TestDbs
  let fx: Fixture

  beforeAll(() => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  it.each([
    ['Ugyldig Slug', '910000004', 'school_slug_format'],
    ['ok-slug-but-bad-org', '910000005', 'school_org_number_valid'],
  ])(
    'rejects slug %j with org number %s (AC-12)',
    async (slug, org, constraint) => {
      const failed = await dbs.owner
        .query(
          `insert into school (slug, display_name, org_number) values ($1, 'Test', $2)`,
          [slug, org],
        )
        .then(
          () => undefined,
          (error: unknown) => mapConstraintError(error),
        )

      expect(failed).toEqual({ kind: 'check_failed', constraint })
    },
  )

  describe('a closed school keeps its status (AC-18)', () => {
    it.each([
      ["status = 'active', closed_at = null"],
      ["status = 'suspended', closed_at = null"],
      ["closed_at = now() - interval '1 day'"],
    ])(
      'refuses %s on the owner, and changes nothing on the platform role',
      async (set) => {
        const s = await fx.school('closed')
        const update = `update school set ${set} where id = $1`

        expect(
          await dbs.owner.query(update, [s.id]).then(
            () => undefined,
            (error: unknown) => mapConstraintError(error),
          ),
        ).toEqual({
          kind: 'check_failed',
          constraint: 'school_closed_is_final',
        })
        expect((await dbs.platform.pool.query(update, [s.id])).rowCount).toBe(0)
      },
    )

    it('lets the platform close an open school', async () => {
      const open = await fx.school()

      await dbs.platform.pool.query(
        `update school set status = 'closed', closed_at = now() where id = $1`,
        [open.id],
      )

      const { rows } = await dbs.owner.query(
        'select status from school where id = $1',
        [open.id],
      )
      expect(rows).toEqual([{ status: 'closed' }])
    })
  })

  // Any path that sets the context, not only withSchool (which also switches to read only).
  describe('the open school rule (AC-22)', () => {
    let closed: { id: string; slug: string }
    let account: string
    let existing: string

    beforeAll(async () => {
      closed = await fx.school('closed')
      account = await fx.user()
      existing = await fx.member({
        schoolId: closed.id,
        userId: account,
        role: 'faglig_leder',
      })
    })

    // Sets the context by hand on the app role, then runs `fn` and rolls back.
    async function inClosedSchool<T>(
      fn: (client: pg.PoolClient) => Promise<T>,
    ): Promise<T> {
      const client = await dbs.app.pool.connect()
      try {
        await client.query('begin')
        await client.query(
          `select set_config('app.user_id', $1, true), set_config('app.school_id', $2, true)`,
          [account, closed.id],
        )
        return await fn(client)
      } finally {
        await client.query('rollback')
        client.release()
      }
    }

    it('still reads the closed school on the app role', async () => {
      const rows = await inClosedSchool(async (c) => {
        const members = await c.query('select id from member')
        const schools = await c.query('select id from school')
        return [members.rowCount, schools.rowCount]
      })

      expect(rows).toEqual([1, 1])
    })

    it('rejects an insert into a school table with 42501', async () => {
      const state = await inClosedSchool((c) =>
        sqlState(
          c.query(
            `insert into member (school_id, given_name, family_name, role, status)
             values ($1, 'Ny', 'Lærer', 'teacher', 'no_login')`,
            [closed.id],
          ),
        ),
      )

      expect(state).toBe('42501')
    })

    it('changes zero rows on update, the school row included', async () => {
      const counts = await inClosedSchool(async (c) => {
        const members = await c.query(
          `update member set given_name = 'Endret' where id = $1`,
          [existing],
        )
        const schools = await c.query(
          `update school set display_name = 'Endret' where id = $1`,
          [closed.id],
        )
        const locked = await c.query(
          'select id from school where id = $1 for no key update',
          [closed.id],
        )
        return [members.rowCount, schools.rowCount, locked.rowCount]
      })

      expect(counts).toEqual([0, 0, 0])
    })

    it('changes zero rows on delete, on case_person, the one school table the app may delete from', async () => {
      const { rows } = await dbs.owner.query<{ id: string }>(
        `insert into case_file (school_id, type, number, title, stage, step, owner_member_id, audience)
         values ($1, 'deviation', 1, 'Lukket skole', 'new', 'reported', $2, 'standard')
         returning id`,
        [closed.id, existing],
      )
      await dbs.owner.query(
        `insert into case_person (school_id, case_id, member_id, role)
         values ($1, $2, $3, 'reporter')`,
        [closed.id, rows[0]?.id, existing],
      )

      const counts = await inClosedSchool(async (c) => {
        const seen = await c.query('select 1 from case_person')
        const deleted = await c.query('delete from case_person')
        return [seen.rowCount, deleted.rowCount]
      })

      expect(counts).toEqual([1, 0])
    })

    it('rejects a first leader invite into a closed school with no leader on the platform role, and renames nothing', async () => {
      const empty = await fx.school('closed')
      const waiting = await fx.member({
        schoolId: empty.id,
        userId: await fx.user(),
        role: 'faglig_leder',
        status: 'invited',
      })

      expect(
        await sqlState(
          dbs.platform.pool.query(
            `insert into member (school_id, user_id, given_name, family_name, role, status)
             values ($1, $2, 'Første', 'Leder', 'faglig_leder', 'invited')`,
            [empty.id, await fx.user()],
          ),
        ),
      ).toBe('42501')
      const revoked = await dbs.platform.pool.query(
        `update member set status = 'no_login', user_id = null where id = $1`,
        [waiting],
      )
      const renamed = await dbs.platform.pool.query(
        `update school set display_name = 'Nedlagt skole' where id = $1`,
        [empty.id],
      )

      expect([revoked.rowCount, renamed.rowCount]).toEqual([0, 0])
    })

    it('leaves the owner free to write a closed school, for the purge', async () => {
      const changed = await dbs.owner.query(
        `update member set given_name = given_name where id = $1`,
        [existing],
      )

      expect(changed.rowCount).toBe(1)
    })

    it('keeps app_school_is_closed away from the platform role', async () => {
      expect(
        await sqlState(
          dbs.platform.pool.query('select app_school_is_closed()'),
        ),
      ).toBe('42501')
    })
  })

  it('refuses to change a slug on the platform role (AC-12)', async () => {
    const s = await fx.school()
    expect(
      await sqlState(
        dbs.platform.pool.query(
          `update school set slug = 'nytt-slug' where id = $1`,
          [s.id],
        ),
      ),
    ).toBe('42501')
  })

  it('checks org numbers in the database exactly as isValidOrgNumber does in core (AC-12)', async () => {
    const samples = [
      '974760673',
      '923609016',
      '910000004',
      '100000040',
      '000000000',
      '974760674',
      '910000005',
      ...Array.from({ length: 10 }, (_, d) => `10000013${d}`),
      '97476067',
      '97476067a',
      '９７４７６０６７３',
    ]

    const { rows } = await dbs.owner.query<{ n: string; valid: boolean }>(
      'select n, is_valid_org_number(n) as valid from unnest($1::text[]) with ordinality as t(n, i) order by i',
      [samples],
    )

    expect(rows).toEqual(
      samples.map((n) => ({ n, valid: isValidOrgNumber(n) })),
    )
  })

  it('checks slugs in the database exactly as isValidSlug does in core (AC-12)', async () => {
    const samples = [
      'abc',
      'trafikkskole-nord',
      'a1-b2-c3',
      '123',
      'x'.repeat(48),
      'ab',
      'x'.repeat(49),
      'Trafikk',
      '-start',
      'end-',
      'two--dashes',
      'æøå',
      'with space',
      'under_score',
      'abc\n',
    ]
    const client = await dbs.owner.connect()
    const accepted: { slug: string; valid: boolean }[] = []
    try {
      await client.query('begin')
      for (const slug of samples) {
        await client.query('savepoint probe')
        try {
          await client.query(
            `insert into school (slug, display_name, org_number) values ($1, 'Probe', '910000004')`,
            [slug],
          )
          accepted.push({ slug, valid: true })
        } catch (error) {
          if (mapConstraintError(error).constraint !== 'school_slug_format') {
            throw error
          }
          accepted.push({ slug, valid: false })
        }
        await client.query('rollback to savepoint probe')
      }
    } finally {
      await client.query('rollback')
      client.release()
    }

    expect(accepted).toEqual(
      samples.map((slug) => ({ slug, valid: isValidSlug(slug) })),
    )
  })
})
