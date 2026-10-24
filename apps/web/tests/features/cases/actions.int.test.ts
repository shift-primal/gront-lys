import { randomUUID } from 'node:crypto'
import { nesteCount } from '@gront-lys/core/inbox'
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
  type FieldsData,
  type MoveData,
  moveCaseAction,
  olderCaseLinesAction,
  type ReportData,
  reportDeviationAction,
  reportOptionsAction,
  type SectionData,
  saveCaseSectionAction,
  updateCaseFieldsAction,
} from '../../../src/features/cases/actions.ts'
import {
  myInboxAction,
  myInboxCountAction,
} from '../../../src/features/inbox/actions.ts'
import { signedInAs } from '../../support/signed-in'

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
  let former: string
  let office: string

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
    former = await fx.member({ schoolId: school.id, status: 'deactivated' })
    office = await fx.member({
      schoolId: school.id,
      userId: await fx.user(),
      role: 'office',
    })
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
      resolveSession: async () => signedInAs(userId),
      logger: { warn: () => {} },
    }
  }

  function report(
    userId: string,
    id: string,
    slug = school.slug,
    extra: Partial<ReportData> = {},
  ) {
    return runSchoolAction(deps(userId), {
      action: 'case.create',
      data: {
        slug,
        id,
        category: 'near_miss',
        title: 'Glemte speilkontroll',
        text: 'Elev E-4821',
        ...extra,
      },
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
    input: Pick<MoveData, 'to' | 'note' | 'noteId' | 'reason'>,
  ) {
    return runSchoolAction(deps(userId), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId: at.caseId,
        seenEventId: at.seenEventId,
        expectedVersion: at.version,
        ...input,
      },
      handler: moveCaseAction,
    })
  }

  function save(
    userId: string,
    at: Pick<CasePageData, 'caseId' | 'version' | 'seenEventId'>,
    input: Pick<FieldsData, 'fields'>,
  ) {
    return runSchoolAction(deps(userId), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId: at.caseId,
        seenEventId: at.seenEventId,
        expectedVersion: at.version,
        ...input,
      },
      handler: updateCaseFieldsAction,
    })
  }

  function saveSection(
    userId: string,
    at: Pick<CasePageData, 'caseId' | 'seenEventId'>,
    input: Pick<SectionData, 'content' | 'expectedSectionVersion'> & {
      key?: string
    },
  ) {
    return runSchoolAction(deps(userId), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId: at.caseId,
        seenEventId: at.seenEventId,
        key: input.key ?? 'description',
        content: input.content,
        expectedSectionVersion: input.expectedSectionVersion,
      },
      handler: saveCaseSectionAction,
    })
  }

  async function eventKinds(caseId: string): Promise<string[]> {
    const { rows } = await dbs.owner.query(
      'select kind from case_event where case_id = $1 order by created_at, id',
      [caseId],
    )
    return rows.map((r: { kind: string }) => r.kind)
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
      `select f.owner_member_id, f.category, p.member_id as reporter, s.content
         from case_file f
         join case_person p on p.case_id = f.id and p.role = 'reporter'
         join case_section s on s.case_id = f.id and s.section_key = 'description'
        where f.id = $1`,
      [id],
    )
    expect(rows).toEqual([
      {
        owner_member_id: leader,
        category: 'near_miss',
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

  it('counts exactly the items the inbox lists in Neste, for each viewer (AC-7; spec 0032, AC-10)', async () => {
    for (const userId of [leaderUser, teacherUser]) {
      const count = await runSchoolAction(deps(userId), {
        action: 'case.list',
        data: { slug: school.slug },
        handler: myInboxCountAction,
      })
      expect(count).toEqual({
        ok: true,
        value: {
          count: nesteCount((await inbox(userId)) ?? [], undefined, new Date()),
        },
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
    expect(seen.offered.moves).toEqual([])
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
    expect(seen.offered.moves).toEqual([
      { to: 'handling', stage: 'in_progress', needsReason: false },
      { to: 'closed', stage: 'closed', needsReason: true },
    ])
    expect(
      await move(leaderUser, seen, {
        to: 'handling',
        noteId: randomUUID(),
        note: 'Ringer læreren',
      }),
    ).toEqual({
      ok: true,
      value: { step: 'handling', stage: 'in_progress', visible: true },
    })
    const handling = await page(leaderUser, reference)
    if (!handling) throw new Error('the leader reads the case')
    expect(handling.events.slice(0, 2).map((e) => e.kind)).toEqual([
      'note_added',
      'step_changed',
    ])
    expect(
      (await inbox(leaderUser))?.find((i) => i.reference === reference),
    ).toMatchObject({ group: 'planlagt', reason: { kind: 'handling' } })

    // A close from handling needs the conclusion first (spec 0018, AC-11).
    expect(handling.offered.moves).toEqual([
      {
        to: 'closed',
        stage: 'closed',
        missingSection: 'conclusion',
        needsReason: false,
      },
    ])
    expect(
      await saveSection(leaderUser, handling, {
        key: 'conclusion',
        content: { text: 'Bekreftet', outcome: 'confirmed' },
      }),
    ).toMatchObject({ ok: true })
    const concluded = await page(leaderUser, reference)
    if (!concluded) throw new Error('the leader reads the case')
    expect(concluded.offered.moves[0]?.missingSection).toBeUndefined()

    const closed = await move(leaderUser, concluded, { to: 'closed' })
    expect(closed).toEqual({
      ok: true,
      value: { step: 'closed', stage: 'closed', visible: true },
    })
    expect(await move(leaderUser, concluded, { to: 'closed' })).toEqual(closed)
    expect(
      (await inbox(leaderUser))?.some((i) => i.reference === reference),
    ).toBe(false)
  })

  it('shows another school nothing: no item, and not found on the case (AC-16)', async () => {
    expect(await inbox(strangerUser, other.slug)).toEqual([])
    expect(await page(strangerUser, reference, other.slug)).toBeUndefined()
    expect(await page(strangerUser, reference)).toBeUndefined()
  })

  // Milestone 3's writes, proved on the app role (milestone 4): a second case, reported by the
  // teacher and worked by the leader.
  let edited: string

  async function leaderPage(): Promise<CasePageData> {
    const read = await page(leaderUser, edited)
    if (!read) throw new Error('the leader reads the case')
    return read
  }

  it('gives a teacher no owner options and refuses their forged field writes (AC-14)', async () => {
    const answer = await report(teacherUser, randomUUID())
    edited = answer.ok ? answer.value.reference : ''
    const seen = await page(teacherUser, edited)
    if (!seen) throw new Error('the reporter reads their case')
    expect(seen.ownerOptions).toBeUndefined()
    expect(seen.offered.case).not.toContain('changeSeverity')
    expect(seen.offered.case).not.toContain('changeOwner')
    for (const fields of [
      { severity: 'high' as const },
      { ownerMemberId: teacher },
      // A former member and an id that is no member get the same answer, so the refusal tells
      // nothing about who exists (the status is read only after the check).
      { ownerMemberId: former },
      { ownerMemberId: randomUUID() },
      { dueOn: '2026-12-01' },
      { category: 'equipment' },
    ]) {
      expect(await save(teacherUser, seen, { fields }), 'forged').toEqual({
        ok: false,
        error: 'forbidden',
      })
    }
    expect((await leaderPage()).version).toBe(seen.version)
    // The leader is offered the active members, never a former one.
    const options = (await leaderPage()).ownerOptions?.map((o) => o.id)
    expect(options).toEqual(expect.arrayContaining([leader, teacher]))
    expect(options).not.toContain(former)
  })

  it('refuses an owner who is not active and writes nothing (AC-12)', async () => {
    const seen = await leaderPage()
    expect(
      await save(leaderUser, seen, { fields: { ownerMemberId: former } }),
    ).toEqual({ ok: false, error: 'owner_not_active' })
    expect((await leaderPage()).version).toBe(seen.version)
  })

  it('writes one event per changed field, and asks a reason to move a set due date (AC-12)', async () => {
    const before = await eventKinds((await leaderPage()).caseId)
    const seen = await leaderPage()
    expect(await save(leaderUser, seen, { fields: {} })).toMatchObject({
      ok: true,
    })
    const first = await save(leaderUser, seen, {
      fields: { severity: 'high', dueOn: '2026-11-01' },
    })
    expect(first).toMatchObject({ ok: true })
    const after = await eventKinds(seen.caseId)
    expect(after.slice(before.length).sort()).toEqual([
      'due_set',
      'severity_changed',
    ])

    const set = await leaderPage()
    expect(set).toMatchObject({ severity: 'high', dueOn: '2026-11-01' })
    expect(
      await save(leaderUser, set, { fields: { dueOn: '2026-11-15' } }),
    ).toEqual({ ok: false, error: 'reason_required' })
    expect(await save(leaderUser, set, { fields: { dueOn: null } })).toEqual({
      ok: false,
      error: 'reason_required',
    })
    expect(
      await save(leaderUser, set, {
        fields: { dueOn: '2026-11-15', reason: 'Venter på eleven' },
      }),
    ).toMatchObject({ ok: true })
    expect((await leaderPage()).events[0]).toMatchObject({
      kind: 'due_changed',
      from: '2026-11-01',
      to: '2026-11-15',
      reason: 'Venter på eleven',
    })
  })

  it('refuses a stale field save with the newer lines, and takes the second save (AC-13)', async () => {
    const one = await leaderPage()
    const two = await leaderPage()
    expect(
      await save(leaderUser, one, { fields: { ownerMemberId: teacher } }),
    ).toMatchObject({ ok: true })

    const refused = await save(leaderUser, two, {
      fields: { severity: 'critical' },
    })
    if (refused.ok || !('stale' in refused)) {
      throw new Error(`expected a stale answer, got ${JSON.stringify(refused)}`)
    }
    expect(refused.error).toBe('stale')
    expect(refused.stale.version).toBeGreaterThan(two.version)
    expect(refused.stale.lines.map((l) => l.kind)).toEqual(['owner_changed'])
    expect(refused.stale.names[teacher]).toBe('Test Testesen')
    expect((await leaderPage()).severity).toBe('high')

    // The second save goes against the newer version and keeps the owner change.
    expect(
      await save(
        leaderUser,
        {
          caseId: two.caseId,
          version: refused.stale.version,
          seenEventId: refused.stale.seenEventId,
        },
        { fields: { severity: 'critical' } },
      ),
    ).toMatchObject({ ok: true })
    expect(await leaderPage()).toMatchObject({
      severity: 'critical',
      ownerMemberId: teacher,
    })
  })

  it('refuses a stale description save, then writes the second text (AC-13)', async () => {
    // The teacher now owns the case and reported it: the description's writers (spec 0003).
    const teacherPage = async () => {
      const read = await page(teacherUser, edited)
      if (!read) throw new Error('the owner reads the case')
      return read
    }
    const one = await teacherPage()
    const two = await teacherPage()
    const at = one.description?.version
    expect(one.offered.description).toBe(true)
    expect(
      await saveSection(teacherUser, one, {
        content: { text: 'Elev E-4821, første' },
        expectedSectionVersion: at,
      }),
    ).toMatchObject({ ok: true })
    const refused = await saveSection(teacherUser, two, {
      content: { text: 'Elev E-4821, andre' },
      expectedSectionVersion: at,
    })
    if (refused.ok || !('stale' in refused)) {
      throw new Error(`expected a stale answer, got ${JSON.stringify(refused)}`)
    }
    expect(refused.stale.descriptionVersion).toBeGreaterThan(at ?? 0)
    expect(
      await saveSection(
        teacherUser,
        { caseId: two.caseId, seenEventId: refused.stale.seenEventId },
        {
          content: { text: 'Elev E-4821, andre' },
          expectedSectionVersion: refused.stale.descriptionVersion,
        },
      ),
    ).toMatchObject({ ok: true })
    expect((await leaderPage()).description?.text).toBe('Elev E-4821, andre')
  })

  it('refuses a stale move, and writes one note for a repeated note id (AC-10, AC-13)', async () => {
    const one = await leaderPage()
    const two = await leaderPage()
    const noteId = randomUUID()
    const start = { to: 'handling', noteId, note: 'Snakker med læreren' }
    expect(await move(leaderUser, one, start)).toMatchObject({ ok: true })
    // A double click on the confirm button sends the same note id again.
    expect(await move(leaderUser, one, start)).toMatchObject({ ok: true })
    const kinds = await eventKinds(one.caseId)
    expect(kinds.filter((k) => k === 'note_added')).toHaveLength(1)

    expect(
      await saveSection(leaderUser, await leaderPage(), {
        key: 'conclusion',
        content: { text: 'Bekreftet', outcome: 'confirmed' },
      }),
    ).toMatchObject({ ok: true })
    const refused = await move(leaderUser, two, { to: 'closed' })
    expect(refused).toMatchObject({ ok: false, error: 'stale' })
    expect(
      await move(leaderUser, await leaderPage(), { to: 'closed' }),
    ).toEqual({
      ok: true,
      value: { step: 'closed', stage: 'closed', visible: true },
    })
  })

  it('offers a closed case only reopen and redaction, and cancel and reopen need a reason (AC-11, AC-14)', async () => {
    const closed = await leaderPage()
    expect(closed.offered).toMatchObject({
      case: ['reopen', 'redact'],
      moves: [],
    })
    expect(await move(leaderUser, closed, { to: 'reopen' })).toEqual({
      ok: false,
      error: 'reason_required',
    })
    expect(
      await move(leaderUser, closed, { to: 'reopen', reason: 'Ny opplysning' }),
    ).toEqual({
      ok: true,
      value: { step: 'handling', stage: 'in_progress', visible: true },
    })

    const open = await leaderPage()
    expect(open.offered.case).not.toContain('reopen')
    expect(await move(leaderUser, open, { to: 'cancel' })).toEqual({
      ok: false,
      error: 'reason_required',
    })
    expect(
      await move(leaderUser, open, { to: 'cancel', reason: 'Meldt to ganger' }),
    ).toMatchObject({ ok: true, value: { stage: 'cancelled' } })
    const cancelled = await leaderPage()
    expect(cancelled.events[0]).toMatchObject({
      kind: 'cancelled',
      reason: 'Meldt to ganger',
    })
    // A cancelled case is frozen: a field save is refused, and only reopen is offered.
    expect(
      await save(leaderUser, cancelled, { fields: { severity: 'low' } }),
    ).toEqual({ ok: false, error: 'case_frozen' })
    expect(cancelled.offered.case).toEqual(['reopen', 'redact'])
  })

  // A viewer who can read no line has no seen event; their writes still go through (review
  // 2026-10-04), and a stale answer then counts every line as new.
  it('saves with no seen event, and a stale answer then brings every line (AC-12, AC-13)', async () => {
    const answer = await report(teacherUser, randomUUID())
    const ref = answer.ok ? answer.value.reference : ''
    const seen = await page(leaderUser, ref)
    if (!seen) throw new Error('the leader reads the case')
    const blind = { ...seen, seenEventId: undefined }
    expect(
      await save(leaderUser, blind, { fields: { severity: 'low' } }),
    ).toMatchObject({ ok: true })

    const refused = await move(leaderUser, blind, { to: 'handling' })
    if (refused.ok || !('stale' in refused)) {
      throw new Error(`expected a stale answer, got ${JSON.stringify(refused)}`)
    }
    const now = await page(leaderUser, ref)
    expect(refused.stale.lines.map((l) => l.id)).toEqual(
      now?.events.map((e) => e.id),
    )
    expect(refused.stale.seenEventId).toBe(now?.events[0]?.id)
  })

  it('pages older lines with their names only, and shows another school nothing (AC-9, AC-16)', async () => {
    const seen = await leaderPage()
    const [newest, ...rest] = seen.events
    if (!newest) throw new Error('the case has lines')
    const older = await runSchoolAction(deps(leaderUser), {
      action: 'case.read',
      data: {
        slug: school.slug,
        caseId: seen.caseId,
        beforeEventId: newest.id,
      },
      handler: olderCaseLinesAction,
    })
    expect(older).toEqual({
      ok: true,
      value: {
        events: rest,
        names: expect.objectContaining({ [leader]: expect.any(String) }),
        olderBeforeEventId: undefined,
      },
    })
    expect(
      await runSchoolAction(deps(strangerUser), {
        action: 'case.read',
        data: {
          slug: other.slug,
          caseId: seen.caseId,
          beforeEventId: newest.id,
        },
        handler: olderCaseLinesAction,
      }),
    ).toEqual({ ok: false, error: 'not_found' })
  })
  // Spec 0018, milestone 1: the category, the report's details and the description's save.
  it('gives the report form the teaching members and today in Oslo (AC-3, AC-6)', async () => {
    const options = await runSchoolAction(deps(teacherUser), {
      action: 'case.create',
      data: { slug: school.slug },
      handler: reportOptionsAction,
    })
    if (!options.ok) throw new Error('every member may report')
    expect(options.value.today).toBe(osloDay(new Date()))
    const ids = options.value.teachers.map((t) => t.id)
    expect(ids).toEqual(expect.arrayContaining([leader, teacher]))
    expect(ids).not.toContain(former)
    expect(ids).not.toContain(office)
  })

  it('writes the details with the report, and drops a vehicle the category hides (AC-3)', async () => {
    const id = randomUUID()
    const today = osloDay(new Date())
    const answer = await report(teacherUser, id, school.slug, {
      category: 'equipment',
      occurredOn: today,
      foundBy: 'routine_control',
      vehicle: 'Bil 3',
      suggestedAffectedMemberId: teacher,
    })
    expect(answer).toMatchObject({ ok: true })
    const { rows } = await dbs.owner.query(
      `select f.category, s.content from case_file f
         join case_section s on s.case_id = f.id and s.section_key = 'description'
        where f.id = $1`,
      [id],
    )
    expect(rows).toEqual([
      {
        category: 'equipment',
        content: {
          text: 'Elev E-4821',
          occurredOn: today,
          foundBy: 'routine_control',
          suggestedAffectedMemberId: teacher,
        },
      },
    ])
    const reported = await page(
      teacherUser,
      answer.ok ? answer.value.reference : '',
    )
    expect(reported).toMatchObject({
      category: 'equipment',
      description: { occurredOn: today, suggestedAffectedMemberId: teacher },
      today,
    })
    expect(reported?.names[teacher]).toBe('Test Testesen')
  })

  it('refuses a date after today, a missing or unknown category and a suggestion who does not teach, writing nothing (AC-1, AC-3, AC-6)', async () => {
    const tomorrow = addDays(osloDay(new Date()), 1)
    const refusals: [Partial<ReportData>, string][] = [
      [{ occurredOn: tomorrow }, 'date_in_future'],
      [{ category: undefined }, 'field_required'],
      [{ category: 'speeding' as never }, 'invalid_category'],
      [{ suggestedAffectedMemberId: office }, 'member_not_found'],
      [{ suggestedAffectedMemberId: former }, 'member_not_found'],
      [{ suggestedAffectedMemberId: randomUUID() }, 'member_not_found'],
    ]
    for (const [extra, error] of refusals) {
      const id = randomUUID()
      expect(await report(teacherUser, id, school.slug, extra), error).toEqual({
        ok: false,
        error,
      })
      const { rows } = await dbs.owner.query(
        'select count(*)::int as n from case_file where id = $1',
        [id],
      )
      expect(rows[0].n).toBe(0)
    }
  })

  it('lets a leader change the category, with its line, and refuses one the type does not list (AC-1)', async () => {
    const answer = await report(teacherUser, randomUUID())
    const ref = answer.ok ? answer.value.reference : ''
    const seen = await page(leaderUser, ref)
    if (!seen) throw new Error('the leader reads the case')
    expect(seen.offered.case).toContain('changeCategory')
    expect(
      await save(leaderUser, seen, { fields: { category: 'speeding' } }),
    ).toEqual({ ok: false, error: 'invalid_category' })
    expect(
      await save(leaderUser, seen, { fields: { category: null } }),
    ).toEqual({ ok: false, error: 'field_required' })
    expect(
      await save(leaderUser, seen, { fields: { category: 'broken_routine' } }),
    ).toMatchObject({ ok: true })
    const after = await page(leaderUser, ref)
    expect(after?.category).toBe('broken_routine')
    expect(after?.events[0]).toMatchObject({
      kind: 'category_changed',
      from: 'near_miss',
      to: 'broken_routine',
    })
    expect((await page(teacherUser, ref))?.offered.case).not.toContain(
      'changeCategory',
    )
  })

  it('saves the description details through saveCaseSection, by its writers only (AC-4)', async () => {
    const answer = await report(teacherUser, randomUUID(), school.slug, {
      category: 'vehicle_incident',
      vehicle: 'EL 12345',
    })
    const ref = answer.ok ? answer.value.reference : ''
    const mine = await page(teacherUser, ref)
    if (!mine?.description)
      throw new Error('the reporter reads the description')
    expect(mine.description.vehicle).toBe('EL 12345')
    expect(mine.teacherOptions?.map((t) => t.id)).toEqual(
      expect.arrayContaining([leader, teacher]),
    )
    const version = mine.description.version
    const yesterday = addDays(osloDay(new Date()), -1)
    expect(
      await saveSection(teacherUser, mine, {
        content: { text: 'Ny tekst', occurredOn: addDays(yesterday, 2) },
        expectedSectionVersion: version,
      }),
    ).toEqual({ ok: false, error: 'date_in_future' })
    expect(
      await saveSection(teacherUser, mine, {
        content: { text: 'Ny tekst', suggestedAffectedMemberId: office },
        expectedSectionVersion: version,
      }),
    ).toEqual({ ok: false, error: 'member_not_found' })
    expect(
      await saveSection(teacherUser, mine, {
        content: { text: 'Ny tekst', foundBy: 'rumour' },
        expectedSectionVersion: version,
      }),
    ).toEqual({ ok: false, error: 'invalid_content' })
    expect(
      await saveSection(teacherUser, mine, {
        content: { text: 'X' },
        key: 'facts',
        expectedSectionVersion: version,
      }),
    ).toMatchObject({ ok: false })
    expect(
      await saveSection(teacherUser, mine, {
        content: {
          text: 'Ny tekst',
          occurredOn: yesterday,
          foundBy: 'own_observation',
          vehicle: 'EL 12345',
          suggestedAffectedMemberId: leader,
        },
        expectedSectionVersion: version,
      }),
    ).toMatchObject({ ok: true })
    expect((await page(leaderUser, ref))?.description).toMatchObject({
      text: 'Ny tekst',
      occurredOn: yesterday,
      foundBy: 'own_observation',
      vehicle: 'EL 12345',
      suggestedAffectedMemberId: leader,
    })
    // The leader owns the case, so writes the description too; someone from another school
    // cannot even see it.
    const asLeader = await page(leaderUser, ref)
    if (!asLeader) throw new Error('the leader reads the case')
    expect(asLeader.offered.description).toBe(true)
    expect(
      await saveSection(strangerUser, asLeader, {
        content: { text: 'Fremmed' },
      }),
    ).toMatchObject({ ok: false })
  })
  // Spec 0018, AC-11: the close rules through moveCase, and what the page offers each viewer.
  it('closes from handling only with a conclusion and from reported only with a reason, writing nothing otherwise (AC-11)', async () => {
    const answer = await report(teacherUser, randomUUID())
    const ref = answer.ok ? answer.value.reference : ''
    const fresh = await page(leaderUser, ref)
    if (!fresh) throw new Error('the leader reads the case')

    // From "Meldt": a reason, no conclusion.
    expect(fresh.offered.moves.find((m) => m.to === 'closed')).toEqual({
      to: 'closed',
      stage: 'closed',
      needsReason: true,
    })
    const before = await eventKinds(fresh.caseId)
    for (const reason of [undefined, '   ']) {
      expect(await move(leaderUser, fresh, { to: 'closed', reason })).toEqual({
        ok: false,
        error: 'reason_required',
      })
    }
    expect(await eventKinds(fresh.caseId)).toEqual(before)
    expect((await page(leaderUser, ref))?.version).toBe(fresh.version)

    // From handling: the conclusion, whoever moves it, the owner as much as the leader.
    expect(await move(leaderUser, fresh, { to: 'handling' })).toMatchObject({
      ok: true,
    })
    const handling = await page(leaderUser, ref)
    if (!handling) throw new Error('the leader reads the case')
    expect(
      await save(leaderUser, handling, {
        fields: { ownerMemberId: teacher },
      }),
    ).toMatchObject({ ok: true })
    const asOwner = await page(teacherUser, ref)
    if (!asOwner) throw new Error('the owner reads the case')
    const asLeader = await page(leaderUser, ref)
    if (!asLeader) throw new Error('the leader reads the case')
    for (const seen of [asOwner, asLeader]) {
      expect(seen.offered.moves).toEqual([
        {
          to: 'closed',
          stage: 'closed',
          missingSection: 'conclusion',
          needsReason: false,
        },
      ])
    }
    const kinds = await eventKinds(asOwner.caseId)
    expect(
      await move(teacherUser, asOwner, { to: 'closed', reason: 'Ferdig' }),
    ).toEqual({ ok: false, error: 'section_required' })
    expect(await eventKinds(asOwner.caseId)).toEqual(kinds)
    expect(
      await saveSection(teacherUser, asOwner, {
        key: 'conclusion',
        content: { text: 'Ikke bekreftet', outcome: 'not_confirmed' },
      }),
    ).toMatchObject({ ok: true })
    const concluded = await page(teacherUser, ref)
    if (!concluded) throw new Error('the owner reads the case')
    expect(concluded.offered.moves).toEqual([
      { to: 'closed', stage: 'closed', needsReason: false },
    ])
    expect(await move(teacherUser, concluded, { to: 'closed' })).toEqual({
      ok: true,
      value: { step: 'closed', stage: 'closed', visible: true },
    })

    // Reopen keeps the conclusion, so closing again needs no new save.
    const closed = await page(leaderUser, ref)
    if (!closed) throw new Error('the leader reads the case')
    expect(
      await move(leaderUser, closed, { to: 'reopen', reason: 'Ny opplysning' }),
    ).toMatchObject({ ok: true })
    const reopened = await page(leaderUser, ref)
    if (!reopened) throw new Error('the leader reads the case')
    expect(reopened.conclusion?.content).toEqual({
      text: 'Ikke bekreftet',
      outcome: 'not_confirmed',
    })
    expect(reopened.offered.moves[0]?.missingSection).toBeUndefined()
    expect(await move(leaderUser, reopened, { to: 'closed' })).toMatchObject({
      ok: true,
    })

    // Closed straight from "Meldt" with its reason on the timeline.
    const other = await report(teacherUser, randomUUID())
    const otherRef = other.ok ? other.value.reference : ''
    const reported = await page(leaderUser, otherRef)
    if (!reported) throw new Error('the leader reads the case')
    expect(
      await move(leaderUser, reported, {
        to: 'closed',
        reason: ' Meldt to ganger ',
      }),
    ).toEqual({
      ok: true,
      value: { step: 'closed', stage: 'closed', visible: true },
    })
    expect((await page(leaderUser, otherRef))?.events[0]).toMatchObject({
      kind: 'closed',
      reason: 'Meldt to ganger',
    })
  })
})
