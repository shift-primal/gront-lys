import { randomUUID } from 'node:crypto'
import { addDays, osloDay } from '@gront-lys/core/oslo'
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
  saveCaseSectionAction,
} from '../../../src/features/cases/actions.ts'
import {
  createTeaDeviationAction,
  startTeaCorrectionAction,
  type TeaReportData,
  teaReportOptionsAction,
} from '../../../src/features/tea/actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0021, AC-1 to AC-5, AC-13 and AC-14 on the app role, under RLS: "Meld TEA-avvik" through
// its server function body, the receipt's reference, the title built at the edge, the derived
// due date, the case page narrowed by `sectionSteps`, and what the reporter never sees. Dates
// come from the test's own clock in Europe/Oslo, as the server's do.
describe.skipIf(!testEnv)('TEA deviations through the server functions', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let leaderless: { id: string; slug: string }
  const users: Record<string, string> = {}
  const members: Record<string, string> = {}
  const today = osloDay(new Date())
  const trainingOn = addDays(today, -1)

  function id(record: Record<string, string>, name: string): string {
    const value = record[name]
    if (!value) throw new Error(`no ${name}`)
    return value
  }

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    for (const [name, role] of Object.entries({
      leader: 'faglig_leder',
      office: 'office',
      teacher: 'teacher',
      other: 'teacher',
    })) {
      users[name] = await fx.user()
      members[name] = await fx.member({
        schoolId: school.id,
        userId: users[name],
        role,
      })
    }
    leaderless = await fx.school()
    users.alone = await fx.user()
    members.alone = await fx.member({
      schoolId: leaderless.id,
      userId: users.alone,
      role: 'teacher',
    })
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function deps(name: string): SchoolDeps {
    return {
      db: dbs.app.db,
      resolveSession: async () => signedInAs(id(users, name)),
      logger: { warn: () => {} },
    }
  }

  function input(overrides: Partial<TeaReportData> = {}): TeaReportData {
    return {
      slug: school.slug,
      id: randomUUID(),
      category: 'not_registered',
      classCode: 'B',
      studentReference: '40213',
      trainingOn,
      foundOn: today,
      foundWhere: 'reporting',
      registrationType: 'ordinary',
      ...overrides,
    }
  }

  function report(name: string, data: TeaReportData) {
    return runSchoolAction(deps(name), {
      action: 'case.create',
      data,
      handler: createTeaDeviationAction,
    })
  }

  async function reported(name = 'teacher'): Promise<string> {
    const answer = await report(name, input())
    if (!answer.ok) throw new Error(String(answer.error))
    return answer.value.reference
  }

  async function page(name: string, reference: string): Promise<CasePageData> {
    const read = await runSchoolAction(deps(name), {
      action: 'case.read',
      data: { slug: school.slug, reference },
      handler: caseByReferenceAction,
    })
    if (!read.ok) throw new Error(`${name} cannot read ${reference}`)
    return read.value
  }

  function save(
    name: string,
    at: CasePageData,
    key: 'report' | 'triage' | 'investigation',
    content: Record<string, unknown>,
    expectedSectionVersion?: number,
  ) {
    return runSchoolAction(deps(name), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId: at.caseId,
        seenEventId: at.seenEventId,
        key,
        content,
        expectedSectionVersion,
      },
      handler: saveCaseSectionAction,
    })
  }

  function move(name: string, at: CasePageData, to: string, reason?: string) {
    return runSchoolAction(deps(name), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId: at.caseId,
        seenEventId: at.seenEventId,
        expectedVersion: at.version,
        to,
        reason,
      },
      handler: moveCaseAction,
    })
  }

  // "Start retting" (spec 0035, AC-2), naming `corrector` as who fixes it in TSK.
  function start(name: string, at: CasePageData, corrector: string) {
    return runSchoolAction(deps(name), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId: at.caseId,
        seenEventId: at.seenEventId,
        expectedVersion: at.version,
        correctorMemberId: id(members, corrector),
      },
      handler: startTeaCorrectionAction,
    })
  }

  it('reports one case per form id and answers its reference (AC-2, AC-3)', async () => {
    const data = input()
    const first = await report('teacher', data)
    const again = await report('teacher', data)
    expect(first.ok).toBe(true)
    if (!first.ok || !again.ok) throw new Error('refused')
    expect(first.value.reference).toMatch(/^TEA-\d+$/)
    expect(again.value.reference).toBe(first.value.reference)
  })

  it('builds the title from the error type, class and training date, never the elevnummer (AC-2)', async () => {
    const reference = await reported()
    const leader = await page('leader', reference)
    const [year, month, day] = trainingOn.split('-')
    expect(leader.title).toBe(`Ikke meldt inn, B, ${day}.${month}.${year}`)
    expect(leader.title).not.toContain('40213')
    expect(leader.ownerMemberId).toBe(id(members, 'leader'))
    expect(leader.category).toBe('not_registered')
  })

  it('rebuilds the title when "Meldingen" gets another training date (AC-2, issue 164)', async () => {
    const reference = await reported()
    const before = await page('leader', reference)
    const earlier = addDays(trainingOn, -2)
    const saved = await save(
      'leader',
      before,
      'report',
      { ...before.teaReport?.content, trainingOn: earlier },
      before.teaReport?.version,
    )
    expect(saved.ok).toBe(true)
    const after = await page('leader', reference)
    const [year, month, day] = earlier.split('-')
    expect(after.title).toBe(`Ikke meldt inn, B, ${day}.${month}.${year}`)
    expect(after.dueOn).toBe(addDays(earlier, 4))
  })

  it('derives the due date four calendar days after the training (AC-5)', async () => {
    const leader = await page('leader', await reported())
    expect(leader.dueOn).toBe(addDays(trainingOn, 4))
    expect(leader.offered.case).not.toContain('changeDue')
    expect(leader.offered.case).not.toContain('changeTitle')
  })

  it('shows the reporter the report and the spine, the leader the current step as forms (AC-3, AC-4)', async () => {
    const reference = await reported()
    const mine = await page('teacher', reference)
    expect(mine.viewerIsReporter).toBe(true)
    expect(mine.teaReport?.content?.studentReference).toBe('40213')
    expect(mine.teaReport?.canSave).toBe(false)
    expect(mine.teaTriage).toBe(undefined)
    expect(mine.teaBackfill).toBe(false)

    const leader = await page('leader', reference)
    expect(leader.teaReport?.canSave).toBe(true)
    expect(leader.teaTriage).toEqual({
      version: undefined,
      content: undefined,
      canSave: true,
    })

    // A colleague who is not on the case does not see it at all.
    await expect(page('other', reference)).rejects.toThrow()
  })

  it('locks a step section once the case moves on, and hides the reasons from the reporter (AC-4, AC-13)', async () => {
    const reference = await reported()
    let leader = await page('leader', reference)
    const triage = { isTeaError: true, text: 'Timen mangler i TSK.' }
    expect((await save('leader', leader, 'triage', triage)).ok).toBe(true)
    leader = await page('leader', reference)
    expect((await start('leader', leader, 'leader')).ok).toBe(true)

    leader = await page('leader', reference)
    expect(leader.step).toBe('correcting')
    expect(leader.teaTriage?.canSave).toBe(false)
    expect(leader.teaTriage?.content).toEqual(triage)
    expect(leader.teaReport?.canSave).toBe(true)
    expect(await save('leader', leader, 'triage', triage, 1)).toEqual({
      ok: false,
      error: 'section_closed',
    })

    // The report at correcting re-derives the due date, marked as derived (spec 0035).
    const earlier = addDays(trainingOn, -1)
    const saved = await save(
      'leader',
      leader,
      'report',
      {
        studentReference: '40213',
        trainingOn: earlier,
        foundOn: today,
        foundWhere: 'reporting',
        registrationType: 'backfill',
      },
      1,
    )
    expect(saved.ok).toBe(true)
    leader = await page('leader', reference)
    expect(leader.dueOn).toBe(addDays(earlier, 4))
    expect(leader.teaBackfill).toBe(true)
    const derived = leader.events.find((e) => e.kind === 'due_changed')
    expect(derived?.derived).toBe(true)
    expect(derived?.reason).toBe(undefined)

    const reason = 'Opplæringen var meldt inn likevel.'
    expect((await move('leader', leader, 'cancel', reason)).ok).toBe(true)
    const mine = await page('teacher', reference)
    const cancelled = mine.events.find((e) => e.kind === 'cancelled')
    expect(cancelled?.reason).toBe(undefined)
    expect(cancelled?.reasonHidden).toBe(true)
    expect(mine.events.some((e) => e.sectionKey === 'triage')).toBe(false)
    expect(mine.teaTriage).toBe(undefined)
    const theirs = await page('leader', reference)
    expect(theirs.events.find((e) => e.kind === 'cancelled')?.reason).toBe(
      reason,
    )
    // Frozen: only what was saved shows, read only.
    expect(theirs.teaTriage?.canSave).toBe(false)
    expect(theirs.teaReport?.canSave).toBe(false)
  })

  it('refuses a bad elevnummer, dates before the training and a TSK date never reported (AC-14)', async () => {
    expect(
      await report('teacher', input({ studentReference: '12345678901' })),
    ).toEqual({ ok: false, error: 'student_reference_invalid' })
    expect(
      await report('teacher', input({ foundOn: addDays(trainingOn, -1) })),
    ).toEqual({ ok: false, error: 'date_before_training' })
    expect(
      await report('teacher', input({ tskReportedOn: trainingOn })),
    ).toEqual({ ok: false, error: 'tsk_date_not_allowed' })
    expect(
      await report(
        'teacher',
        input({ teacherMemberId: id(members, 'office') }),
      ),
    ).toEqual({ ok: false, error: 'member_not_found' })
  })

  it('answers no_owner at a school with no active faglig leder (AC-2)', async () => {
    expect(await report('alone', input({ slug: leaderless.slug }))).toEqual({
      ok: false,
      error: 'no_owner',
    })
  })

  it('offers the classes, the teaching members, today, and a teacher card prefill (AC-2)', async () => {
    const options = (teacherMemberId?: string) =>
      runSchoolAction(deps('office'), {
        action: 'case.create',
        data: { slug: school.slug, teacherMemberId },
        handler: teaReportOptionsAction,
      })
    const plain = await options()
    if (!plain.ok) throw new Error('refused')
    expect(plain.value.today).toBe(today)
    expect(plain.value.classes.some((c) => c.code === 'B')).toBe(true)
    expect(plain.value.teachers.map((t) => t.id)).toContain(
      id(members, 'teacher'),
    )
    expect(plain.value.teachers.map((t) => t.id)).not.toContain(
      id(members, 'office'),
    )
    const prefilled = await options(id(members, 'teacher'))
    expect(prefilled.ok && prefilled.value.teacherMemberId).toBe(
      id(members, 'teacher'),
    )
    const notTeaching = await options(id(members, 'office'))
    expect(notTeaching.ok && notTeaching.value.teacherMemberId).toBe(undefined)
  })
})
