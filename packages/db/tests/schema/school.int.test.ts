import { isValidOrgNumber, isValidSlug } from '@gront-lys/core/tenancy'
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
    const failure = (promise: Promise<unknown>) =>
      promise.then(
        () => undefined,
        (error: unknown) => mapConstraintError(error),
      )
    const closedIsFinal = {
      kind: 'check_failed',
      constraint: 'school_closed_is_final',
    }

    it.each([
      ["status = 'active', closed_at = null"],
      ["status = 'suspended', closed_at = null"],
      ["closed_at = now() - interval '1 day'"],
    ])('refuses %s on the platform role and on the owner', async (set) => {
      const s = await fx.school('closed')
      const update = `update school set ${set} where id = $1`

      expect(await failure(dbs.platform.pool.query(update, [s.id]))).toEqual(
        closedIsFinal,
      )
      expect(await failure(dbs.owner.query(update, [s.id]))).toEqual(
        closedIsFinal,
      )
    })

    it('still lets other columns change, and an open school close', async () => {
      const closed = await fx.school('closed')
      const open = await fx.school()

      await dbs.platform.pool.query(
        `update school set display_name = 'Nedlagt skole' where id = $1`,
        [closed.id],
      )
      await dbs.platform.pool.query(
        `update school set status = 'closed', closed_at = now() where id = $1`,
        [open.id],
      )

      const { rows } = await dbs.owner.query(
        'select status from school where id = any ($1)',
        [[closed.id, open.id]],
      )
      expect(rows).toEqual([{ status: 'closed' }, { status: 'closed' }])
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
