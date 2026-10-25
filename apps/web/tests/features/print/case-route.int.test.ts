import { randomUUID } from 'node:crypto'
import { extractText, getDocumentProxy } from 'unpdf'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from '../../../../../packages/db/tests/support/test-db.ts'
import {
  runSchoolAction,
  type SchoolDeps,
} from '../../../src/features/access/school-fn.ts'
import {
  type CasePageData,
  caseByReferenceAction,
  moveCaseAction,
  reportDeviationAction,
} from '../../../src/features/cases/actions.ts'
import { addCaseEntryAction } from '../../../src/features/cases/entry-actions.ts'
import { createFollowUpAction } from '../../../src/features/cases/follow-up-actions.ts'
import { casePrintSpec } from '../../../src/features/print/case-spec.tsx'
import { renderQueue } from '../../../src/features/print/render-queue.ts'
import {
  type PrintDeps,
  printRoute,
} from '../../../src/features/print/route.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0036, milestone 2: one avvik as a printout through `printRoute`, for each reader AC-11
// names, with and without the internal notes, and a long case printed whole.
describe.skipIf(!testEnv)('the case printout', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let leaderUser: string
  let deputyUser: string
  let teacherUser: string
  let inArea: string
  let outside: string
  let followUp: string
  const origin = 'http://localhost:3000'
  const now = new Date('2026-11-03T09:30:00Z')
  const facts = 248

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
    deputyUser = await fx.user()
    const deputy = await fx.member({
      schoolId: school.id,
      userId: deputyUser,
      role: 'deputy_lead',
    })
    teacherUser = await fx.user()
    await fx.member({ schoolId: school.id, userId: teacherUser })
    await dbs.owner.query(
      `update member set given_name = 'Kari', family_name = 'Nordmann' where id = $1`,
      [leader],
    )
    await dbs.owner.query(
      `insert into deputy_area_assignment (school_id, area, member_id, assigned_on)
       values ($1, 'mc', $2, '2026-01-01')`,
      [school.id, deputy],
    )
    inArea = await report('Mobilbruk under kjøretime', 'A2')
    outside = await report('Glatt føre ved skolen', 'B')
    const created = await runSchoolAction(deps(leaderUser), {
      action: 'case.create',
      data: {
        slug: school.slug,
        id: randomUUID(),
        title: 'Øv på speilrutinen',
        ownerMemberId: leader,
        dueOn: '2099-06-01',
      },
      handler: createFollowUpAction,
    })
    if (!created.ok) throw new Error('the leader creates a follow up')
    followUp = created.value.reference
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function deps(userId: string | undefined): SchoolDeps {
    return {
      db: dbs.app.db,
      resolveSession: async () => signedInAs(userId),
      logger: { warn: () => {} },
    }
  }

  async function report(title: string, classCode: string): Promise<string> {
    const answer = await runSchoolAction(deps(teacherUser), {
      action: 'case.create',
      data: {
        slug: school.slug,
        id: randomUUID(),
        category: 'broken_routine',
        title,
        text: 'Læreren svarte i telefonen under en time.',
        classCode,
      },
      handler: reportDeviationAction,
    })
    if (!answer.ok) throw new Error('the report goes through')
    return answer.value.reference
  }

  async function page(reference: string): Promise<CasePageData> {
    const read = await runSchoolAction(deps(leaderUser), {
      action: 'case.read',
      data: { slug: school.slug, reference },
      handler: caseByReferenceAction,
    })
    if (!read.ok) throw new Error('the case opens')
    return read.value
  }

  async function addFact(caseId: string, text: string) {
    const added = await runSchoolAction(deps(leaderUser), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId,
        id: randomUUID(),
        key: 'facts',
        content: { text },
      },
      handler: addCaseEntryAction,
    })
    if (!added.ok) throw new Error('the leader adds a fact')
  }

  const printDeps = (userId: string | undefined): PrintDeps => ({
    ...deps(userId),
    now: () => now,
    origin,
    queue: renderQueue({ waitMs: 10_000, budgetMs: 20_000 }),
    logger: { warn: () => {}, info: () => {} },
    reportError: () => {},
  })

  const print = (
    userId: string | undefined,
    reference: string,
    fields: Record<string, string> = {},
  ) =>
    printRoute(
      printDeps(userId),
      new Request(`${origin}/s/${school.slug}/utskrift/sak/${reference}`, {
        method: 'POST',
        headers: { origin },
        body: new URLSearchParams(fields),
      }),
      school.slug,
      casePrintSpec(reference),
    )

  const textOf = async (answer: Response | 'not_found') => {
    if (answer === 'not_found') throw new Error('not found')
    expect(answer.status).toBe(200)
    const pdf = await getDocumentProxy(
      new Uint8Array(await answer.arrayBuffer()),
    )
    const { text } = await extractText(pdf, { mergePages: true })
    return text
  }

  it('makes a case with a note on a step change and a fact', async () => {
    const reported = await page(inArea)
    expect(reported.canPrint).toBe(true)
    const moved = await runSchoolAction(deps(leaderUser), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId: reported.caseId,
        seenEventId: reported.seenEventId,
        expectedVersion: reported.version,
        to: 'handling',
        noteId: randomUUID(),
        note: 'Ringer læreren i morgen',
      },
      handler: moveCaseAction,
    })
    expect(moved).toMatchObject({ ok: true })
    await addFact(reported.caseId, 'Telefonen lå i midtkonsollen.')
  })

  it('answers the leader a dated PDF of the case, notes left out (AC-10, AC-12, AC-13)', async () => {
    const answer = await print(leaderUser, inArea)
    if (answer === 'not_found') throw new Error('not found')
    expect(answer.headers.get('content-disposition')).toBe(
      `attachment; filename="${school.slug}-${inArea}-2026-11-03.pdf"`,
    )
    const text = await textOf(answer)
    for (const words of [
      `${inArea} Mobilbruk under kjøretime`,
      'Læreren svarte i telefonen under en time.',
      'Telefonen lå i midtkonsollen.',
      'Hendelser',
      'La til et faktum',
      'Kari Nordmann',
    ]) {
      expect(text).toContain(words)
    }
    expect(text).not.toContain('Ikke arkivert utskrift')
    expect(text).not.toContain('Ringer læreren i morgen')
  })

  it('adds the internal notes when asked (AC-12)', async () => {
    const text = await textOf(
      await print(leaderUser, inArea, { notater: 'med' }),
    )
    expect(text).toContain('Notat: Ringer læreren i morgen')
    expect(await print(leaderUser, inArea, { notater: 'ja' })).toBe('not_found')
    // One Logg row per download, with the case and whether the notes came along (AC-15).
    const { rows } = await dbs.owner.query(
      `select subject_case_id, with_notes from audit_event
        where school_id = $1 and kind = 'case_printed' order by created_at`,
      [school.id],
    )
    const { caseId } = await page(inArea)
    expect(rows).toEqual([
      { subject_case_id: caseId, with_notes: false },
      { subject_case_id: caseId, with_notes: true },
    ])
  })

  it('prints for a deputy lead in the case’s area only (AC-11)', async () => {
    await textOf(await print(deputyUser, inArea))
    expect(await print(deputyUser, outside)).toBe('not_found')
    expect((await page(outside)).canPrint).toBe(true)
  })

  it('answers not found for a teacher, another type and a made up reference (AC-2, AC-11)', async () => {
    expect(await print(teacherUser, inArea)).toBe('not_found')
    expect(await print(leaderUser, followUp)).toBe('not_found')
    expect((await page(followUp)).canPrint).toBe(false)
    expect(await print(leaderUser, 'AVV-99999')).toBe('not_found')
    expect(await print(leaderUser, 'tull')).toBe('not_found')
  })

  it('keeps a restricted case from the deputy, not from the faglig leder (AC-11)', async () => {
    await dbs.owner.query(
      `update case_file set audience = 'restricted'
       where school_id = $1 and id = $2`,
      [school.id, (await page(inArea)).caseId],
    )
    expect(await print(deputyUser, inArea)).toBe('not_found')
    await textOf(await print(leaderUser, inArea))
  })

  it('prints every event of a long case (AC-13)', async () => {
    const { caseId } = await page(outside)
    for (let i = 1; i <= facts; i++) await addFact(caseId, `Fakta nr. ${i}`)
    const text = await textOf(await print(leaderUser, outside))
    expect(text.match(/La til et faktum/g)?.length).toBe(facts)
    expect(text).toContain(`Fakta nr. ${facts}`)
    // The report's own events come first, so the whole timeline is past 250.
    expect(text).toContain('Glatt føre ved skolen')
  }, 60_000)
})
