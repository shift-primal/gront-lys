import { randomUUID } from 'node:crypto'
import { err } from '@gront-lys/core/result'
import { extractText, getDocumentProxy } from 'unpdf'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from '../../../../../packages/db/tests/support/test-db.ts'
import { runSchoolAction } from '../../../src/features/access/school-fn.ts'
import {
  addPlanExecutionAction,
  addPlanLineAction,
  changePlanLineAction,
  createPlanAction,
  removePlanLineAction,
  withdrawPlanExecutionAction,
} from '../../../src/features/planning/actions.ts'
import { planPrintSpec } from '../../../src/features/print/plan-spec.tsx'
import { renderQueue } from '../../../src/features/print/render-queue.ts'
import {
  type PrintDeps,
  printRoute,
} from '../../../src/features/print/route.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0036, milestone 1: the annual plan's printout through `printRoute`, as the route file
// calls it. The PDF's text is read back, so the test checks what a tilsyn gets on paper.
describe.skipIf(!testEnv)('the annual plan printout', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let leaderUser: string
  let leader: string
  let teacherUser: string
  let teacher: string
  let officeUser: string
  const origin = 'http://localhost:3000'
  // Made in January, locked 1 February, printed 2 April 2026.
  const january = new Date('2026-01-10T10:00:00Z')
  const february = new Date('2026-02-15T10:00:00Z')
  const now = new Date('2026-04-02T08:12:00Z')
  const planId = randomUUID()
  const doneLine = randomUUID()
  const lateLine = randomUUID()
  const removedLine = randomUUID()
  const execution = randomUUID()
  const withdrawn = randomUUID()
  const warnings: Record<string, unknown>[] = []
  const infos: Record<string, unknown>[] = []

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    leaderUser = await fx.user()
    leader = await fx.member({
      schoolId: school.id,
      userId: leaderUser,
      role: 'faglig_leder',
    })
    teacherUser = await fx.user()
    teacher = await fx.member({ schoolId: school.id, userId: teacherUser })
    officeUser = await fx.user()
    await fx.member({ schoolId: school.id, userId: officeUser, role: 'office' })
    await dbs.owner.query(
      `update member set given_name = 'Kari', family_name = 'Nordmann' where id = $1`,
      [leader],
    )
    await dbs.owner.query(
      `update member set given_name = 'Łukasz', family_name = 'Dvořák' where id = $1`,
      [teacher],
    )
    await dbs.owner.query(
      `update school set legal_name = 'Nord Trafikkskole AS' where id = $1`,
      [school.id],
    )
    await dbs.owner.query(
      `insert into class_offered (school_id, class_code, offered_from)
       values ($1, 'B', '2020-01-01')`,
      [school.id],
    )
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  const schoolDeps = (userId: string | undefined) => ({
    db: dbs.app.db,
    resolveSession: async () => signedInAs(userId),
    logger: { warn: () => {} },
  })

  const deps = (
    userId: string | undefined,
    queue = renderQueue({ waitMs: 10_000, budgetMs: 20_000 }),
  ): PrintDeps => ({
    ...schoolDeps(userId),
    now: () => now,
    origin,
    queue,
    logger: {
      warn: (fields) => warnings.push(fields),
      info: (fields) => infos.push(fields),
    },
    reportError: () => {},
  })

  const post = (
    fields: Record<string, string>,
    headers: Record<string, string> = { origin },
  ) =>
    new Request(`${origin}/s/${school.slug}/utskrift/arsplan`, {
      method: 'POST',
      headers,
      body: new URLSearchParams(fields),
    })

  const print = (
    userId: string | undefined,
    fields: Record<string, string> = { ar: '2026' },
    options: {
      headers?: Record<string, string>
      queue?: PrintDeps['queue']
    } = {},
  ) =>
    printRoute(
      deps(userId, options.queue),
      post(fields, options.headers),
      school.slug,
      planPrintSpec,
    )

  // The Logg rows of the plan's printouts (milestone 3, AC-15).
  const logged = async () => {
    const { rows } = await dbs.owner.query<{
      subject_plan_id: string
      actor_member_id: string
    }>(
      `select subject_plan_id, actor_member_id from audit_event
        where school_id = $1 and kind = 'plan_printed'`,
      [school.id],
    )
    return rows
  }

  const textOf = async (response: Response) => {
    const pdf = await getDocumentProxy(
      new Uint8Array(await response.arrayBuffer()),
    )
    const { totalPages, text } = await extractText(pdf, { mergePages: false })
    return { totalPages, pages: text, all: text.join('\n') }
  }

  const line = (id: string, topic: string, month: number) => ({
    id,
    planId,
    memberId: teacher,
    kind: 'both' as const,
    classCode: 'B',
    topic,
    when: 'month' as const,
    fromMonth: month,
    toMonth: undefined,
    purpose: 'routine' as const,
    comment: undefined,
    reason: undefined,
  })

  it('makes a plan with a done line, a late line, a removed line and a change after the lock date', async () => {
    const as = { action: 'plan.manage', hideForbidden: true } as const
    const run = async <T>(
      at: Date,
      data: T,
      handler: (ctx: never, at: Date) => Promise<unknown>,
    ) =>
      expect(
        await runSchoolAction(schoolDeps(leaderUser), {
          ...as,
          data: { slug: school.slug, ...data },
          handler: (ctx) => handler(ctx as never, at),
        }),
      ).toMatchObject({ ok: true })
    await run(
      january,
      { id: planId, year: 2026, lockOn: '2026-02-01', method: 'Samtaler' },
      createPlanAction as never,
    )
    for (const [id, topic, month] of [
      [doneLine, 'Kjøring i by', 2],
      [lateLine, 'Trinn 4', 3],
      [removedLine, 'Mørkekjøring', 11],
    ] as const) {
      await run(january, line(id, topic, month), addPlanLineAction as never)
    }
    await run(
      february,
      {
        id: execution,
        lineId: doneLine,
        doneOn: '2026-02-12',
        method: 'lesson_observation',
        note: 'Fulgte en time i bykjøring.',
        coPresentMemberId: undefined,
      },
      addPlanExecutionAction as never,
    )
    await run(
      february,
      {
        id: withdrawn,
        lineId: lateLine,
        doneOn: '2026-02-13',
        method: 'conversation',
        note: 'Registrert på feil linje.',
        coPresentMemberId: undefined,
      },
      addPlanExecutionAction as never,
    )
    await run(
      february,
      { executionId: withdrawn, expectedVersion: 1, reason: 'Feil linje' },
      withdrawPlanExecutionAction as never,
    )
    const {
      id: _id,
      planId: _plan,
      memberId: _member,
      ...fields
    } = line(lateLine, 'Trinn 4 i by', 3)
    await run(
      february,
      {
        ...fields,
        lineId: lateLine,
        expectedVersion: 1,
        reason: 'Flyttet etter sykdom',
      },
      changePlanLineAction as never,
    )
    await run(
      february,
      { lineId: removedLine, expectedVersion: 1, reason: 'Lagt inn to ganger' },
      removePlanLineAction as never,
    )
  })

  it('answers the leader a dated PDF with the frame on every page (AC-1, AC-8, AC-10)', async () => {
    const answer = await print(leaderUser)
    if (answer === 'not_found') throw new Error('not found')
    expect(answer.status).toBe(200)
    expect(Object.fromEntries(answer.headers)).toMatchObject({
      'content-type': 'application/pdf',
      'content-disposition': `attachment; filename="${school.slug}-arsplan-2026-2026-04-02.pdf"`,
      'cache-control': 'no-store',
    })
    const length = Number(answer.headers.get('content-length'))
    const { totalPages, pages, all } = await textOf(answer)
    expect(length).toBeGreaterThan(1000)
    expect(totalPages).toBeGreaterThanOrEqual(2)
    pages.forEach((page, i) => {
      expect(page).toContain('Nord Trafikkskole AS')
      expect(page).toContain('Org.nr. 910000004')
      expect(page).toContain('Plan for veiledning og kontroll 2026')
      expect(page).toContain(
        `Skrevet ut 02.04.2026 10:12 av Kari Nordmann, faglig leder · Side ${i + 1} av ${totalPages}`,
      )
      expect(page).toContain('Ikke arkivert utskrift')
    })
    expect(pages.at(-1)).toContain('Kari Nordmann, faglig leder')
    expect(pages.at(-1)).toContain('Underskrift')
    // Latin Extended renders as text, not as missing glyphs.
    expect(all).toContain('Łukasz Dvořák, lærer')
    expect(infos.at(-1)).toMatchObject({
      event: 'print_rendered',
      kind: 'plan',
      schoolId: school.id,
      memberId: leader,
      bytes: length,
    })
    expect(Object.keys(infos.at(-1) ?? {}).sort()).toEqual(
      ['bytes', 'event', 'kind', 'memberId', 'ms', 'schoolId'].sort(),
    )
  })

  it('prints the plan’s lines, executions, removed lines and changes after the lock date (AC-6, AC-7)', async () => {
    const answer = await print(leaderUser)
    if (answer === 'not_found') throw new Error('not found')
    const { all } = await textOf(answer)
    for (const text of [
      'Låsedato',
      '1. februar 2026',
      'Laget',
      '10. januar 2026',
      'Ikke avsluttet',
      'Samtaler',
      'Kjøring i by',
      'Februar · Veiledning og kontroll · Klasse B',
      'Gjennomført',
      '12. februar 2026 · Hospitering i timen',
      'Fulgte en time i bykjøring.',
      'Utført av Kari Nordmann',
      'Ikke bekreftet',
      'Trinn 4 i by',
      'Forsinket per utskriftsdato',
      'Trukket tilbake 15. februar 2026: Feil linje',
      'Fjernede linjer',
      'Mørkekjøring',
      'Lagt inn to ganger',
      'Lærere uten linje i planen',
      'Endringer etter låsedatoen',
      '15.02.2026 11:00 · Kari Nordmann, faglig leder',
      'Grunn: Flyttet etter sykdom',
    ]) {
      expect(all).toContain(text)
    }
    // No day count on a dated printout, and the record is not a change.
    expect(all).not.toMatch(/dager? forsinket/)
    expect(all).not.toContain('Registrerte gjennomført')
  })

  it('writes a Logg row for each of the two downloads, naming the plan (AC-15)', async () => {
    expect(await logged()).toEqual([
      { subject_plan_id: planId, actor_member_id: leader },
      { subject_plan_id: planId, actor_member_id: leader },
    ])
  })

  it('answers not found for a year without a plan, a bad form, a wrong origin, and anyone but the leader (AC-2, AC-5)', async () => {
    expect(await print(leaderUser, { ar: '2025' })).toBe('not_found')
    expect(await print(leaderUser, { ar: 'tjue' })).toBe('not_found')
    expect(await print(leaderUser, {})).toBe('not_found')
    expect(
      await print(leaderUser, undefined, {
        headers: { origin: 'https://evil.example' },
      }),
    ).toBe('not_found')
    expect(await print(leaderUser, undefined, { headers: {} })).toBe(
      'not_found',
    )
    expect(await print(teacherUser)).toBe('not_found')
    expect(await print(officeUser)).toBe('not_found')
    // A refused member never reaches the throttle (AC-3).
    const counted = await dbs.owner.query(
      `select 1 from rate_limit where key = $1`,
      [`utskrift:${teacher}`],
    )
    expect(counted.rowCount).toBe(0)
    // Nothing refused is logged (AC-15).
    expect(await logged()).toHaveLength(2)
  })

  it('sends a signed out request to sign in, back to the plan of that year (AC-2)', async () => {
    const answer = await print(undefined)
    if (answer === 'not_found') throw new Error('not found')
    expect(answer.status).toBe(303)
    expect(answer.headers.get('location')).toBe(
      `/logg-inn?til=${encodeURIComponent(`/s/${school.slug}/arsplan?ar=2026`)}`,
    )
  })

  it('sends a render that waited or ran too long back with `feil`, and logs ids only (AC-4)', async () => {
    const answer = await print(leaderUser, undefined, {
      queue: async () => err('busy'),
    })
    if (answer === 'not_found') throw new Error('not found')
    expect(answer.status).toBe(303)
    expect(answer.headers.get('location')).toBe(
      `/s/${school.slug}/arsplan?ar=2026&utskrift=feil`,
    )
    expect(warnings.at(-1)).toMatchObject({
      event: 'print_refused',
      kind: 'plan',
      reason: 'busy',
    })
    expect(await logged()).toHaveLength(2)
  })

  it('refuses the 21st printout in ten minutes with `for-mange` (AC-3)', async () => {
    await dbs.owner.query(
      `update rate_limit set count = 20, last_request = $2 where key = $1`,
      [`utskrift:${leader}`, now.getTime()],
    )
    const answer = await print(leaderUser)
    if (answer === 'not_found') throw new Error('not found')
    expect(answer.status).toBe(303)
    expect(answer.headers.get('location')).toBe(
      `/s/${school.slug}/arsplan?ar=2026&utskrift=for-mange`,
    )
    expect(await logged()).toHaveLength(2)
  })

  it('lets the last leader of a closed school download, read only, and logs nothing (AC-5, AC-15)', async () => {
    await dbs.owner.query(`delete from rate_limit where key = $1`, [
      `utskrift:${leader}`,
    ])
    await dbs.owner.query(
      `update school set status = 'closed', closed_at = now() where id = $1`,
      [school.id],
    )
    const answer = await print(leaderUser)
    if (answer === 'not_found') throw new Error('not found')
    expect(answer.status).toBe(200)
    expect(answer.headers.get('content-type')).toBe('application/pdf')
    expect(await logged()).toHaveLength(2)
  })
})
