import { randomUUID } from 'node:crypto'
import { redact } from '@gront-lys/core/cases'
import { addDays, osloDay } from '@gront-lys/core/oslo'
import { accessActor, redactEvent, withSchool } from '@gront-lys/db'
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
  moveMeetingAction,
  saveMinutesAndCloseAction,
  updateCaseFieldsAction,
} from '../../../src/features/cases/actions.ts'
import { addDeviationEntryAction } from '../../../src/features/cases/entry-actions.ts'
import {
  createFollowUpAction,
  followUpOptionsAction,
} from '../../../src/features/cases/follow-up-actions.ts'
import { createMeetingAction } from '../../../src/features/meetings/actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0020, AC-7 to AC-10 on the app role, under RLS: "Flytt møtet", the date rules of moves,
// decisions and their follow ups (one per decision, by its chain root, settled for a viewer who
// cannot see the follow up), a redacted decision a leader settles by correcting it, and "Lagre
// referat og lukk". Dates come from today in Europe/Oslo by the app's clock, never the database's.
describe.skipIf(!testEnv)('closing a meeting on the app role', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  const users: Record<string, string> = {}
  const members: Record<string, string> = {}
  const today = osloDay(new Date())
  const later = addDays(today, 30)
  const guidanceId = randomUUID()
  const staffId = randomUUID()
  let guidanceRef: string
  let staffRef: string

  function who(name: string): string {
    const value = members[name]
    if (!value) throw new Error(`no ${name}`)
    return value
  }

  function deps(name: string): SchoolDeps {
    return {
      db: dbs.app.db,
      resolveSession: async () => signedInAs(users[name]),
      logger: { warn: () => {} },
    }
  }

  function createMeeting(
    name: string,
    input: {
      id: string
      category: 'guidance' | 'all_staff'
      dueOn: string
      title: string
    },
  ) {
    return runSchoolAction(deps(name), {
      action: 'case.create',
      data: {
        slug: school.slug,
        ...input,
        participantMemberIds: [who('teacher')],
        startsAt: '09:00',
        durationMinutes: 60,
        classCode: undefined,
        agenda: [],
      },
      handler: createMeetingAction,
    })
  }

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    for (const [name, role] of Object.entries({
      leader: 'faglig_leder',
      office: 'office',
      teacher: 'teacher',
    })) {
      users[name] = await fx.user()
      members[name] = await fx.member({
        schoolId: school.id,
        userId: users[name],
        role,
      })
    }
    const guidance = await createMeeting('leader', {
      id: guidanceId,
      category: 'guidance',
      dueOn: today,
      title: 'Veiledning',
    })
    if (!guidance.ok) throw new Error('the leader creates the meeting')
    guidanceRef = guidance.value.reference
    const staff = await createMeeting('office', {
      id: staffId,
      category: 'all_staff',
      dueOn: later,
      title: 'Personalmøte',
    })
    if (!staff.ok) throw new Error('office creates the meeting')
    staffRef = staff.value.reference
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  async function page(name: string, reference: string): Promise<CasePageData> {
    const read = await runSchoolAction(deps(name), {
      action: 'case.read',
      data: { slug: school.slug, reference },
      handler: caseByReferenceAction,
    })
    if (!read.ok) throw new Error(`${name} cannot read ${reference}`)
    return read.value
  }

  async function move(
    name: string,
    caseId: string,
    reference: string,
    to: string,
  ) {
    const p = await page(name, reference)
    return runSchoolAction(deps(name), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId,
        seenEventId: p.seenEventId,
        expectedVersion: p.version,
        to,
      },
      handler: moveCaseAction,
    })
  }

  async function flytt(
    name: string,
    caseId: string,
    reference: string,
    input: {
      dueOn?: string
      startsAt?: string
      durationMinutes?: number
      reason?: string
    },
  ) {
    const p = await page(name, reference)
    return runSchoolAction(deps(name), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId,
        seenEventId: p.seenEventId,
        expectedVersion: p.version,
        expectedPlanVersion: p.meetingPlan?.version,
        dueOn: input.dueOn ?? p.dueOn ?? today,
        plan: {
          startsAt: input.startsAt ?? '09:00',
          durationMinutes: input.durationMinutes ?? 60,
        },
        reason: input.reason,
      },
      handler: moveMeetingAction,
    })
  }

  async function decide(
    name: string,
    caseId: string,
    content: Record<string, unknown>,
    correctsEventId?: string,
  ): Promise<string> {
    const id = randomUUID()
    const added = await runSchoolAction(deps(name), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId,
        id,
        key: 'decisions',
        content,
        correctsEventId,
      },
      handler: addDeviationEntryAction,
    })
    if (!added.ok) throw new Error(`${name} cannot decide: ${added.error}`)
    return id
  }

  async function saveMinutes(
    name: string,
    caseId: string,
    reference: string,
    close: boolean,
  ) {
    const p = await page(name, reference)
    return runSchoolAction(deps(name), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId,
        seenEventId: p.seenEventId,
        expectedVersion: p.version,
        expectedSectionVersion: p.minutes?.version,
        content: { summary: 'Vi ble enige om to ting.' },
        close,
      },
      handler: saveMinutesAndCloseAction,
    })
  }

  function followUp(name: string, sourceCaseId: string, sourceEventId: string) {
    return runSchoolAction(deps(name), {
      action: 'case.create',
      data: {
        slug: school.slug,
        id: randomUUID(),
        title: 'Følg opp vedtaket',
        ownerMemberId: who(name),
        dueOn: later,
        sourceCaseId,
        sourceEventId,
      },
      handler: createFollowUpAction,
    })
  }

  async function count(query: string, values: unknown[]): Promise<number> {
    const { rows } = await dbs.owner.query<{ n: string }>(query, values)
    return Number(rows[0]?.n)
  }

  it('refuses holding a meeting dated after today, and says so on the move (AC-7, AC-10)', async () => {
    const office = await page('office', staffRef)
    expect(office.offered.moves).toContainEqual(
      expect.objectContaining({ to: 'held', blocked: 'meeting_in_future' }),
    )
    expect(await move('office', staffId, staffRef, 'held')).toEqual({
      ok: false,
      error: 'meeting_in_future',
    })
    expect(office.canMoveMeeting).toBe(true)
    expect((await page('teacher', staffRef)).canMoveMeeting).toBe(false)
  })

  it('moves the time with no reason as a plan save, and a new date only with one (AC-7)', async () => {
    expect(
      await flytt('office', staffId, staffRef, { startsAt: '10:15' }),
    ).toMatchObject({ ok: true })
    const after = await page('office', staffRef)
    expect(after.meetingPlan?.content).toEqual({
      startsAt: '10:15',
      durationMinutes: 60,
    })
    expect(after.events[0]).toMatchObject({
      kind: 'section_saved',
      sectionKey: 'plan',
    })
    const newDate = addDays(later, 7)
    expect(
      await flytt('office', staffId, staffRef, {
        dueOn: newDate,
        startsAt: '10:15',
      }),
    ).toEqual({ ok: false, error: 'reason_required' })
    expect(
      await flytt('office', staffId, staffRef, {
        dueOn: newDate,
        startsAt: '10:15',
        reason: 'Kollisjon med eksamen',
      }),
    ).toMatchObject({ ok: true })
    expect((await page('office', staffRef)).dueOn).toBe(newDate)
    // "Ansvar og frist" never moves a meeting's date.
    const p = await page('office', staffRef)
    expect(
      await runSchoolAction(deps('office'), {
        action: 'case.update',
        data: {
          slug: school.slug,
          caseId: staffId,
          expectedVersion: p.version,
          fields: { dueOn: today, reason: 'Tidligere' },
        },
        handler: updateCaseFieldsAction,
      }),
    ).toEqual({ ok: false, error: 'field_not_allowed' })
  })

  it('refuses a kind the office owner may not create, so a leader takes over first (AC-2)', async () => {
    const p = await page('leader', staffRef)
    expect(
      await runSchoolAction(deps('leader'), {
        action: 'case.update',
        data: {
          slug: school.slug,
          caseId: staffId,
          expectedVersion: p.version,
          fields: { category: 'guidance' },
        },
        handler: updateCaseFieldsAction,
      }),
    ).toEqual({ ok: false, error: 'owner_category_mismatch' })
    // Nor is a pedagogical meeting handed to office (the spec's invariant).
    const guidance = await page('leader', guidanceRef)
    expect(
      await runSchoolAction(deps('leader'), {
        action: 'case.update',
        data: {
          slug: school.slug,
          caseId: guidanceId,
          expectedVersion: guidance.version,
          fields: { ownerMemberId: who('office') },
        },
        handler: updateCaseFieldsAction,
      }),
    ).toEqual({ ok: false, error: 'owner_category_mismatch' })
  })

  it('holds a meeting dated today, then refuses a date after today (AC-7)', async () => {
    expect(await move('leader', guidanceId, guidanceRef, 'held')).toMatchObject(
      { ok: true },
    )
    expect(
      await flytt('leader', guidanceId, guidanceRef, {
        dueOn: later,
        reason: 'Ny dato',
      }),
    ).toEqual({ ok: false, error: 'meeting_in_future' })
  })

  let firstDecision: string
  let correctedDecision: string

  it('needs the minutes, then a follow up for each open decision, to close (AC-8, AC-10)', async () => {
    firstDecision = await decide('leader', guidanceId, {
      text: 'Øve på speilrutinen',
      needsFollowUp: true,
    })
    await decide('leader', guidanceId, {
      text: 'Ingen endring i kjøreplanen',
      needsFollowUp: false,
    })
    // A correction keeps the chain: the follow up later links to its root.
    correctedDecision = await decide(
      'leader',
      guidanceId,
      { text: 'Øve på speilrutinen hver uke', needsFollowUp: true },
      firstDecision,
    )
    expect(await move('leader', guidanceId, guidanceRef, 'closed')).toEqual({
      ok: false,
      error: 'section_required',
    })
    const leader = await page('leader', guidanceRef)
    expect(leader.decisions?.filter((d) => d.open)).toEqual([
      {
        rootId: firstDecision,
        eventId: correctedDecision,
        open: true,
        linked: false,
      },
    ])
    expect(leader.canSpawn).toBe(true)
    expect((await page('teacher', guidanceRef)).canSpawn).toBe(false)
    // "Lagre referat og lukk" saves alone and answers the open decision.
    expect(await saveMinutes('leader', guidanceId, guidanceRef, true)).toEqual({
      ok: true,
      value: { sectionVersion: 1, closed: false, openDecisions: 1 },
    })
    const saved = await page('leader', guidanceRef)
    expect(saved.step).toBe('held')
    expect(saved.minutes?.version).toBe(1)
    expect(saved.offered.moves).toContainEqual(
      expect.objectContaining({ to: 'closed', blocked: 'decisions_open' }),
    )
    expect(await move('leader', guidanceId, guidanceRef, 'closed')).toEqual({
      ok: false,
      error: 'decisions_open',
    })
  })

  it('prefills the follow up from the decision and the participants, and links it to the root (AC-8, AC-9)', async () => {
    const options = await runSchoolAction(deps('leader'), {
      action: 'case.create',
      data: {
        slug: school.slug,
        sourceCaseId: guidanceId,
        sourceEventId: correctedDecision,
      },
      handler: followUpOptionsAction,
    })
    expect(options.ok && options.value.source).toMatchObject({
      caseId: guidanceId,
      decisionEventId: firstDecision,
      text: 'Øve på speilrutinen hver uke',
      affectedMemberIds: [who('teacher')],
    })
    const made = await followUp('leader', guidanceId, correctedDecision)
    if (!made.ok) throw new Error(`no follow up: ${made.error}`)
    expect(
      await count(
        `select count(*) as n from case_link
         where to_case_id = $1 and source_event_id = $2 and kind = 'created_from'`,
        [guidanceId, firstDecision],
      ),
    ).toBe(1)
    // One follow up per decision, whichever entry of its chain is named.
    expect(await followUp('leader', guidanceId, firstDecision)).toEqual({
      ok: false,
      error: 'invalid_source',
    })
    const leader = await page('leader', guidanceRef)
    expect(
      leader.decisions?.find((d) => d.rootId === firstDecision),
    ).toMatchObject({
      open: false,
      linked: true,
      followUpReference: made.value.reference,
    })
  })

  it('refuses a decision of another meeting or an event that is no decision (AC-9)', async () => {
    const staffDecision = await decide('leader', staffId, {
      text: 'Ny rutine for nøkler',
      needsFollowUp: true,
    })
    expect(await followUp('leader', guidanceId, staffDecision)).toEqual({
      ok: false,
      error: 'invalid_source',
    })
    const { rows } = await dbs.owner.query<{ id: string }>(
      `select id from case_event where case_id = $1 and kind = 'created'`,
      [guidanceId],
    )
    const created = rows[0]?.id
    if (!created) throw new Error('no created event')
    expect(await followUp('leader', guidanceId, created)).toEqual({
      ok: false,
      error: 'invalid_source',
    })
  })

  it('shows the office organiser a decision settled by a follow up they cannot see (AC-8)', async () => {
    const staff = await page('office', staffRef)
    const open = staff.decisions?.find((d) => d.open)
    if (!open) throw new Error('no open decision')
    // An all staff meeting prefills nobody, so the follow up is the leader's alone.
    const options = await runSchoolAction(deps('leader'), {
      action: 'case.create',
      data: {
        slug: school.slug,
        sourceCaseId: staffId,
        sourceEventId: open.rootId,
      },
      handler: followUpOptionsAction,
    })
    expect(options.ok && options.value.source?.affectedMemberIds).toEqual([])
    expect(await followUp('leader', staffId, open.rootId)).toMatchObject({
      ok: true,
    })
    const after = await page('office', staffRef)
    expect(after.decisions?.find((d) => d.rootId === open.rootId)).toEqual({
      rootId: open.rootId,
      eventId: open.eventId,
      open: false,
      linked: true,
    })
    expect(after.links).toEqual([])
  })

  it('counts a redacted decision as open until a leader corrects it (AC-8)', async () => {
    const redacted = await decide('leader', guidanceId, {
      text: 'Elevens navn stod her',
      needsFollowUp: false,
    })
    const done = await withSchool(
      dbs.app.db,
      { userId: users.leader ?? '', slug: school.slug },
      (tx, scope) =>
        redactEvent(tx, {
          caseId: guidanceId,
          eventId: redacted,
          actor: accessActor(scope),
          act: (e) =>
            redact(
              e,
              { reason: 'Navn på elev' },
              {
                now: new Date(),
                actor: { kind: 'member', memberId: who('leader') },
              },
            ),
        }),
    )
    expect(done).toMatchObject({ ok: true, value: { ok: true } })
    const open = (await page('leader', guidanceRef)).decisions?.find(
      (d) => d.rootId === redacted,
    )
    expect(open).toMatchObject({ open: true, linked: false })
    expect(
      (await page('leader', guidanceRef)).entrySections.find(
        (s) => s.key === 'decisions',
      )?.correctsRedacted,
    ).toBe(true)
    await decide(
      'leader',
      guidanceId,
      { text: 'Vedtaket gjaldt kjøreplanen', needsFollowUp: false },
      redacted,
    )
    expect(
      (await page('leader', guidanceRef)).decisions?.find(
        (d) => d.rootId === redacted,
      ),
    ).toMatchObject({ open: false })
  })

  it('refuses the office organiser settling a redacted decision through an older entry (AC-8)', async () => {
    const first = await decide('office', staffId, {
      text: 'Nøklene samles inn',
      needsFollowUp: true,
    })
    const second = await decide(
      'office',
      staffId,
      { text: 'Nøklene samles inn fredag', needsFollowUp: true },
      first,
    )
    const done = await withSchool(
      dbs.app.db,
      { userId: users.leader ?? '', slug: school.slug },
      (tx, scope) =>
        redactEvent(tx, {
          caseId: staffId,
          eventId: second,
          actor: accessActor(scope),
          act: (e) =>
            redact(
              e,
              { reason: 'Navn på elev' },
              {
                now: new Date(),
                actor: { kind: 'member', memberId: who('leader') },
              },
            ),
        }),
    )
    expect(done).toMatchObject({ ok: true, value: { ok: true } })
    // The first entry is not redacted, but correcting it would settle the chain.
    expect(
      await runSchoolAction(deps('office'), {
        action: 'case.update',
        data: {
          slug: school.slug,
          caseId: staffId,
          id: randomUUID(),
          key: 'decisions',
          content: { text: 'Ingen tiltak', needsFollowUp: false },
          correctsEventId: first,
        },
        handler: addDeviationEntryAction,
      }),
    ).toEqual({ ok: false, error: 'invalid_correction' })
    expect(
      (await page('office', staffRef)).decisions?.find(
        (d) => d.rootId === first,
      ),
    ).toMatchObject({ open: true })
  })

  it('closes with "Lagre referat og lukk" once nothing is open (AC-10)', async () => {
    expect(await saveMinutes('leader', guidanceId, guidanceRef, true)).toEqual({
      ok: true,
      value: { sectionVersion: undefined, closed: true, openDecisions: 0 },
    })
    const closed = await page('leader', guidanceRef)
    expect(closed.stage).toBe('closed')
    // Reopened, a meeting dated today lands on held.
    const reopened = await runSchoolAction(deps('leader'), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId: guidanceId,
        seenEventId: closed.seenEventId,
        expectedVersion: closed.version,
        to: 'reopen',
        reason: 'Mangler et vedtak',
      },
      handler: moveCaseAction,
    })
    expect(reopened).toMatchObject({ ok: true })
    expect((await page('leader', guidanceRef)).step).toBe('held')
  })
})
