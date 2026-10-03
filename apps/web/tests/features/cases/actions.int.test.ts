import { randomUUID } from 'node:crypto'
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
  type MoveData,
  moveCaseAction,
  reportDeviationAction,
} from '../../../src/features/cases/actions.ts'
import {
  myInboxAction,
  myInboxCountAction,
} from '../../../src/features/inbox/actions.ts'

// Spec 0007 on the app role, under RLS: the report, the inbox, the case page and the moves.
describe.skipIf(!testEnv)('the core loop on the app role', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let other: { id: string; slug: string }
  let leaderUser: string
  let teacherUser: string
  let strangerUser: string
  let leader: string
  let teacher: string

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    other = await fx.school()
    leaderUser = await fx.user()
    leader = await fx.member({
      schoolId: school.id,
      userId: leaderUser,
      role: 'faglig_leder',
    })
    teacherUser = await fx.user()
    teacher = await fx.member({ schoolId: school.id, userId: teacherUser })
    strangerUser = await fx.user()
    await fx.member({
      schoolId: other.id,
      userId: strangerUser,
      role: 'faglig_leder',
    })
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function deps(userId: string): SchoolDeps {
    return {
      db: dbs.app.db,
      resolveUserId: async () => userId,
      logger: { warn: () => {} },
    }
  }

  function report(userId: string, id: string, slug = school.slug) {
    return runSchoolAction(deps(userId), {
      action: 'case.create',
      data: { slug, id, title: 'Glemte speilkontroll', text: 'Elev E-4821' },
      handler: reportDeviationAction,
    })
  }

  async function page(userId: string, reference: string, slug = school.slug) {
    const read = await runSchoolAction(deps(userId), {
      action: 'case.read',
      data: { slug, reference },
      handler: caseByReferenceAction,
    })
    return read.ok ? read.value : undefined
  }

  function move(
    userId: string,
    at: CasePageData,
    input: Pick<MoveData, 'to' | 'note' | 'noteId'>,
  ) {
    return runSchoolAction(deps(userId), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId: at.caseId,
        seenEventId: at.seenEventId ?? '',
        expectedVersion: at.version,
        ...input,
      },
      handler: moveCaseAction,
    })
  }

  async function inbox(userId: string, slug = school.slug) {
    const answer = await runSchoolAction(deps(userId), {
      action: 'case.list',
      data: { slug },
      handler: myInboxAction,
    })
    return answer.ok ? answer.value.items : undefined
  }

  let reference: string

  it('lets a teacher who is not the owner report: the case, reporter and description all write (AC-1)', async () => {
    const id = randomUUID()
    const answer = await report(teacherUser, id)
    expect(answer).toMatchObject({ ok: true })
    reference = answer.ok ? answer.value.reference : ''
    expect(reference).toMatch(/^AVV-\d+$/)
    const { rows } = await dbs.owner.query(
      `select f.owner_member_id, p.member_id as reporter, s.content
         from case_file f
         join case_person p on p.case_id = f.id and p.role = 'reporter'
         join case_section s on s.case_id = f.id and s.section_key = 'description'
        where f.id = $1`,
      [id],
    )
    expect(rows).toEqual([
      {
        owner_member_id: leader,
        reporter: teacher,
        content: { text: 'Elev E-4821' },
      },
    ])
  })

  it('makes one case of a double submit with the same form id (AC-2)', async () => {
    const id = randomUUID()
    const first = await report(teacherUser, id)
    const again = await report(teacherUser, id)
    expect(again).toEqual(first)
    const { rows } = await dbs.owner.query(
      'select count(*)::int as n from case_file where id = $1',
      [id],
    )
    expect(rows[0].n).toBe(1)
  })

  it("puts the report in the leader's inbox, never in the reporter's own (AC-3)", async () => {
    const items = await inbox(leaderUser)
    const item = items?.find((i) => i.reference === reference)
    expect(item).toMatchObject({
      group: 'venter',
      action: 'vurder',
      reason: { kind: 'new_mine', reporterName: 'Test Testesen' },
    })
    expect(
      (await inbox(teacherUser))?.some((i) => i.reference === reference),
    ).toBe(false)
  })

  it('counts exactly the items the inbox lists, for each viewer (AC-7)', async () => {
    for (const userId of [leaderUser, teacherUser]) {
      const count = await runSchoolAction(deps(userId), {
        action: 'case.list',
        data: { slug: school.slug },
        handler: myInboxCountAction,
      })
      expect(count).toEqual({
        ok: true,
        value: { count: (await inbox(userId))?.length },
      })
    }
  })

  it('answers the same not found for a malformed, unknown, too large or hidden reference (AC-9)', async () => {
    for (const ref of ['AVV-017', 'AVV-1e3', 'AVV-99999999999', 'XYZ-1']) {
      expect(await page(leaderUser, ref), ref).toBeUndefined()
    }
    expect(await page(leaderUser, reference.toLowerCase())).toMatchObject({
      reference,
    })
  })

  it("refuses a teacher's forged move and writes nothing (AC-14)", async () => {
    const seen = await page(teacherUser, reference)
    if (!seen) throw new Error('the reporter reads their case')
    expect(seen.offered.steps).toEqual([])
    expect(await move(teacherUser, seen, { to: 'handling' })).toEqual({
      ok: false,
      error: 'forbidden',
    })
    expect((await page(leaderUser, reference))?.version).toBe(seen.version)
  })

  it('leaves the step unmoved when the note is too long (AC-10)', async () => {
    const seen = await page(leaderUser, reference)
    if (!seen) throw new Error('the leader reads the case')
    const answer = await move(leaderUser, seen, {
      to: 'handling',
      noteId: randomUUID(),
      note: 'x'.repeat(4001),
    })
    expect(answer).toEqual({ ok: false, error: 'invalid_content' })
    expect((await page(leaderUser, reference))?.step).toBe('reported')
  })

  it('moves with a note, step event first, then closes; a repeated close answers as done (AC-10, AC-16)', async () => {
    const seen = await page(leaderUser, reference)
    if (!seen) throw new Error('the leader reads the case')
    expect(seen.offered.steps).toEqual(['handling', 'closed'])
    expect(
      await move(leaderUser, seen, {
        to: 'handling',
        noteId: randomUUID(),
        note: 'Ringer læreren',
      }),
    ).toEqual({ ok: true, value: { step: 'handling', stage: 'in_progress' } })
    const handling = await page(leaderUser, reference)
    if (!handling) throw new Error('the leader reads the case')
    expect(handling.events.slice(0, 2).map((e) => e.kind)).toEqual([
      'note_added',
      'step_changed',
    ])
    expect(
      (await inbox(leaderUser))?.find((i) => i.reference === reference),
    ).toMatchObject({ group: 'planlagt', reason: { kind: 'handling' } })

    const closed = await move(leaderUser, handling, { to: 'closed' })
    expect(closed).toEqual({
      ok: true,
      value: { step: 'closed', stage: 'closed' },
    })
    expect(await move(leaderUser, handling, { to: 'closed' })).toEqual(closed)
    expect(
      (await inbox(leaderUser))?.some((i) => i.reference === reference),
    ).toBe(false)
  })

  it('shows another school nothing: no item, and not found on the case (AC-16)', async () => {
    expect(await inbox(strangerUser, other.slug)).toEqual([])
    expect(await page(strangerUser, reference, other.slug)).toBeUndefined()
    expect(await page(strangerUser, reference)).toBeUndefined()
  })
})
