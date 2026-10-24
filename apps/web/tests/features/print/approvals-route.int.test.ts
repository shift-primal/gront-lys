import { extractText, getDocumentProxy } from 'unpdf'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from '../../../../../packages/db/tests/support/test-db.ts'
import { approvalsPrintSpec } from '../../../src/features/print/approvals-spec.tsx'
import { renderQueue } from '../../../src/features/print/render-queue.ts'
import {
  type PrintDeps,
  printRoute,
} from '../../../src/features/print/route.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0036, milestone 2: the approvals matrix as a landscape printout through `printRoute`, with
// more than nine classes, so the table splits and repeats the names.
describe.skipIf(!testEnv)('the approvals printout', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let leaderUser: string
  let teacherUser: string
  let deputyUser: string
  const origin = 'http://localhost:3000'
  const now = new Date('2026-11-03T09:30:00Z')
  const offered = ['A1', 'A2', 'A', 'B', 'BE', 'C1', 'C1E', 'C', 'CE', 'D', 'T']

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    leaderUser = await fx.user()
    const leader = await fx.member({
      schoolId: school.id,
      userId: leaderUser,
      role: 'faglig_leder',
    })
    teacherUser = await fx.user()
    const teacher = await fx.member({
      schoolId: school.id,
      userId: teacherUser,
    })
    deputyUser = await fx.user()
    await fx.member({
      schoolId: school.id,
      userId: deputyUser,
      role: 'deputy_lead',
    })
    await dbs.owner.query(
      `update member set given_name = 'Ola', family_name = 'Åsheim' where id = $1`,
      [teacher],
    )
    for (const code of offered) {
      await dbs.owner.query(
        `insert into class_offered (school_id, class_code, offered_from, tea_confirmed_on)
         values ($1, $2, '2026-01-01', '2026-01-10')`,
        [school.id, code],
      )
    }
    const { rows } = await dbs.owner.query(
      `insert into class_authorisation (school_id, member_id, class_code)
       values ($1, $2, 'B') returning id`,
      [school.id, teacher],
    )
    await dbs.owner.query(
      `insert into class_authorisation_check (school_id, authorisation_id, shown, checked_on,
         valid_until, confirmed_by_member_id, confirmed_at)
       values ($1, $2, 'svv', '2026-01-01', '2029-12-31', $3, now())`,
      [school.id, rows[0].id, leader],
    )
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  const print = (userId: string | undefined) =>
    printRoute(
      {
        db: dbs.app.db,
        resolveSession: async () => signedInAs(userId),
        now: () => now,
        origin,
        queue: renderQueue({ waitMs: 10_000, budgetMs: 20_000 }),
        logger: { warn: () => {}, info: () => {} },
        reportError: () => {},
      } satisfies PrintDeps,
      new Request(`${origin}/s/${school.slug}/utskrift/godkjenninger`, {
        method: 'POST',
        headers: { origin },
        body: new URLSearchParams(),
      }),
      school.slug,
      approvalsPrintSpec,
    )

  it('answers the leader a landscape PDF split into groups of nine classes (AC-10, AC-14)', async () => {
    const answer = await print(leaderUser)
    if (answer === 'not_found') throw new Error('not found')
    expect(answer.status).toBe(200)
    expect(answer.headers.get('content-disposition')).toBe(
      `attachment; filename="${school.slug}-godkjenninger-2026-11-03.pdf"`,
    )
    const pdf = await getDocumentProxy(
      new Uint8Array(await answer.arrayBuffer()),
    )
    const [, , width = 0, height = 0] = (await pdf.getPage(1)).view
    expect(width).toBeGreaterThan(height)
    const { totalPages, text } = await extractText(pdf, { mergePages: true })
    expect(totalPages).toBeGreaterThanOrEqual(2)
    for (const words of [
      'Klassegodkjenninger per lærer og klasse',
      'Klasse A1',
      'Klasse T',
      'Gyldig til',
      'Ingen',
      'Regodkjenning',
      'Ikke registrert',
    ]) {
      expect(text).toContain(words)
    }
    // Each group of columns repeats the name.
    expect(text.match(/Ola Åsheim/g)?.length).toBe(2)
  })

  it('answers not found for anyone but the faglig leder (AC-2, AC-14)', async () => {
    expect(await print(teacherUser)).toBe('not_found')
    expect(await print(deputyUser)).toBe('not_found')
  })
})
