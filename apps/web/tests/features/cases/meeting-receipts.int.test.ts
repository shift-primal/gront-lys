import { randomUUID } from 'node:crypto'
import { addPerson } from '@gront-lys/core/cases'
import { nesteCount } from '@gront-lys/core/inbox'
import { addDays, osloDay } from '@gront-lys/core/oslo'
import {
  accessActor,
  listInboxCases,
  memberStatus,
  updateCase,
  withSchool,
} from '@gront-lys/db'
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
  confirmMinutesAction,
  moveCaseAction,
  saveMinutesAndCloseAction,
} from '../../../src/features/cases/actions.ts'
import {
  myInboxAction,
  myInboxCountAction,
} from '../../../src/features/inbox/actions.ts'
import { createMeetingAction } from '../../../src/features/meetings/actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0020, AC-11 and AC-12 on the app role, under RLS: read receipts tied to the minutes version
// ("Lest <dato>", "Har lest en eldre versjon", "Ikke lest"), confirming on a closed meeting, a
// repeat that writes nothing, a stale version, and the inbox's "Invitert til møte" and "Bekreft
// referat" with the nav count matching the list. Every date and clock comes from the app, never
// the database: the 60 day window is asked with a `now` the test passes in.
describe.skipIf(!testEnv)('read receipts and the inbox on the app role', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  const users: Record<string, string> = {}
  const members: Record<string, string> = {}
  const today = osloDay(new Date())
  const later = addDays(today, 30)
  const heldId = randomUUID()
  const laterId = randomUUID()
  let heldRef: string
  let laterRef: string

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

  async function createMeeting(id: string, dueOn: string, title: string) {
    const made = await runSchoolAction(deps('leader'), {
      action: 'case.create',
      data: {
        slug: school.slug,
        id,
        category: 'guidance',
        dueOn,
        title,
        participantMemberIds: [who('anna'), who('bo')],
        startsAt: '09:00',
        durationMinutes: 60,
        classCode: undefined,
        agenda: [],
      },
      handler: createMeetingAction,
    })
    if (!made.ok) throw new Error(`the leader creates ${title}`)
    return made.value.reference
  }

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    for (const [name, role] of Object.entries({
      leader: 'faglig_leder',
      anna: 'teacher',
      bo: 'teacher',
      cato: 'teacher',
    })) {
      users[name] = await fx.user()
      members[name] = await fx.member({
        schoolId: school.id,
        userId: users[name],
        role,
      })
    }
    heldRef = await createMeeting(heldId, today, 'Veiledning i dag')
    laterRef = await createMeeting(laterId, later, 'Veiledning senere')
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

  async function saveMinutes(name: string, summary: string, close: boolean) {
    const p = await page(name, heldRef)
    return runSchoolAction(deps(name), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId: heldId,
        seenEventId: p.seenEventId,
        expectedVersion: p.version,
        expectedSectionVersion: p.minutes?.version,
        content: { summary },
        close,
      },
      handler: saveMinutesAndCloseAction,
    })
  }

  function confirm(name: string, sectionVersion: number, receiptId?: string) {
    return runSchoolAction(deps(name), {
      action: 'case.read',
      data: {
        slug: school.slug,
        caseId: heldId,
        receiptId: receiptId ?? randomUUID(),
        sectionVersion,
      },
      handler: confirmMinutesAction,
    })
  }

  async function inbox(name: string) {
    const list = await runSchoolAction(deps(name), {
      action: 'case.list',
      data: { slug: school.slug },
      handler: myInboxAction,
    })
    const count = await runSchoolAction(deps(name), {
      action: 'case.list',
      data: { slug: school.slug },
      handler: myInboxCountAction,
    })
    if (!list.ok || !count.ok) throw new Error(`${name} has no inbox`)
    // The nav count is Neste's length, on the same rule (AC-12; spec 0032, AC-10).
    expect(count.value.count).toBe(
      nesteCount(list.value.items, undefined, list.value.now),
    )
    return list.value.items
  }

  function receiptOf(p: CasePageData, name: string) {
    return p.receipts?.participants.find((r) => r.memberId === who(name))
  }

  function receiptEvents(p: CasePageData) {
    return p.events.filter((e) => e.kind === 'minutes_read')
  }

  it('invites each participant and shows the organiser "Planlagt", never "Vurder" (AC-12)', async () => {
    const anna = (await inbox('anna')).find((i) => i.caseId === laterId)
    expect(anna).toMatchObject({
      group: 'invitert',
      badge: { kind: 'invited' },
      reason: { kind: 'invited', dueOn: later },
      action: 'apne',
    })
    const leader = (await inbox('leader')).find((i) => i.caseId === laterId)
    expect(leader).toMatchObject({
      group: 'planlagt',
      badge: { kind: 'planned' },
      reason: { kind: 'meeting_planned', dueOn: later },
      action: 'apne',
    })
    // A member not on the meeting is not invited.
    expect((await inbox('cato')).map((i) => i.caseId)).not.toContain(laterId)
  })

  it('shows every participant as "Ikke lest" and refuses a confirm before the minutes are saved (AC-11)', async () => {
    const p = await page('anna', heldRef)
    expect(p.receipts).toEqual({
      minutesVersion: undefined,
      participants: [
        { memberId: who('anna'), state: 'unread' },
        { memberId: who('bo'), state: 'unread' },
      ],
      mine: 'unread',
      canConfirm: false,
    })
    expect(await confirm('anna', 1)).toEqual({
      ok: false,
      error: 'section_required',
    })
  })

  it('confirms the current version once, a repeat writing nothing (AC-11)', async () => {
    expect(
      await saveMinutes('leader', 'Vi ble enige om to ting.', false),
    ).toMatchObject({
      ok: true,
      value: { sectionVersion: 1 },
    })
    const before = await page('anna', heldRef)
    expect(before.receipts).toMatchObject({
      minutesVersion: 1,
      canConfirm: true,
    })
    const receiptId = randomUUID()
    expect(await confirm('anna', 1, receiptId)).toEqual({
      ok: true,
      value: { replayed: false },
    })
    // The same click again answers the first receipt.
    expect(await confirm('anna', 1, receiptId)).toEqual({
      ok: true,
      value: { replayed: true },
    })
    // A second confirm of the same version is an empty change.
    expect(await confirm('anna', 1)).toEqual({
      ok: true,
      value: { replayed: false },
    })
    const after = await page('anna', heldRef)
    expect(receiptEvents(after)).toHaveLength(1)
    expect(receiptEvents(after)[0]).toMatchObject({ version: 1 })
    expect(receiptOf(after, 'anna')).toMatchObject({ state: 'read' })
    expect(after.receipts).toMatchObject({ mine: 'read', canConfirm: false })
    // Bo reads Anna's receipt too, and still owes his own.
    const bo = await page('bo', heldRef)
    expect(receiptOf(bo, 'anna')).toMatchObject({ state: 'read' })
    expect(bo.receipts).toMatchObject({ mine: 'unread', canConfirm: true })
  })

  it('refuses an old version as stale, and anyone but a participant (AC-11, AC-15)', async () => {
    expect(await confirm('bo', 2)).toEqual({ ok: false, error: 'stale' })
    // The organiser and leader confirms nothing; a member not on it cannot see it.
    expect(await confirm('leader', 1)).toEqual({
      ok: false,
      error: 'forbidden',
    })
    expect(await confirm('cato', 1)).toMatchObject({ ok: false })
    const leader = await page('leader', heldRef)
    expect(leader.offered.case).not.toContain('confirmMinutes')
    expect(leader.receipts).toMatchObject({ canConfirm: false })
    expect(leader.receipts?.mine).toBeUndefined()
  })

  it('asks a participant without a current receipt to confirm once the meeting closes, also on the closed meeting (AC-11, AC-12)', async () => {
    const p = await page('leader', heldRef)
    const closed = await runSchoolAction(deps('leader'), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId: heldId,
        seenEventId: p.seenEventId,
        expectedVersion: p.version,
        to: 'closed',
      },
      handler: moveCaseAction,
    })
    expect(closed).toMatchObject({ ok: true })
    expect((await inbox('anna')).map((i) => i.caseId)).not.toContain(heldId)
    const bo = (await inbox('bo')).find((i) => i.caseId === heldId)
    expect(bo).toMatchObject({
      group: 'referat',
      badge: { kind: 'confirm_minutes' },
      reason: { kind: 'confirm_minutes' },
      action: 'bekreft',
    })
    expect((await page('bo', heldRef)).offered.case).toContain('confirmMinutes')
    expect(await confirm('bo', 1)).toMatchObject({ ok: true })
    expect((await inbox('bo')).map((i) => i.caseId)).not.toContain(heldId)
  })

  it('asks again after a reopen and new minutes, and stops 60 days after the latest close, by the clock it is given (AC-12)', async () => {
    const day = 24 * 60 * 60 * 1000
    const reopened = await page('leader', heldRef)
    expect(
      await runSchoolAction(deps('leader'), {
        action: 'case.update',
        data: {
          slug: school.slug,
          caseId: heldId,
          seenEventId: reopened.seenEventId,
          expectedVersion: reopened.version,
          to: 'reopen',
          reason: 'Referatet manglet et punkt',
        },
        handler: moveCaseAction,
      }),
    ).toMatchObject({ ok: true })
    expect(
      await saveMinutes('leader', 'Vi ble enige om tre ting.', true),
    ).toMatchObject({ ok: true, value: { sectionVersion: 2, closed: true } })
    const asksBo = async (now: Date) => {
      const read = await withSchool(
        dbs.app.db,
        { userId: users.bo ?? '', slug: school.slug },
        (tx, scope) =>
          listInboxCases(tx, {
            memberId: scope.memberId,
            includeNewUnowned: false,
            fagligLeder: false,
            now,
          }),
      )
      if (!read.ok) throw new Error('Bo has no inbox')
      return read.value.filter((c) => c.id === heldId)
    }
    // The close time the app stamped (`closed_at`, from its own clock), as the inbox reads it.
    const [row] = await asksBo(new Date())
    const latest = row?.closedAt
    if (!latest) throw new Error('the meeting closed again')
    expect(row).toMatchObject({ minutesVersion: 2, minutesReadVersion: 1 })
    const since = async (days: number) =>
      (await asksBo(new Date(latest.getTime() + days * day))).map((c) => c.id)
    expect(await since(59)).toEqual([heldId])
    expect(await since(60)).toEqual([heldId])
    expect(await since(61)).toEqual([])
  })

  it('shows an older receipt as "Har lest en eldre versjon" after new minutes, and asks again (AC-11, AC-12)', async () => {
    const anna = await page('anna', heldRef)
    expect(anna.receipts).toMatchObject({
      minutesVersion: 2,
      mine: 'older',
      canConfirm: true,
    })
    expect(receiptOf(anna, 'bo')).toEqual({
      memberId: who('bo'),
      state: 'older',
    })
    expect(
      (await inbox('anna')).find((i) => i.caseId === heldId),
    ).toMatchObject({ group: 'referat' })
    expect(await confirm('anna', 2)).toMatchObject({ ok: true })
    expect(receiptOf(await page('anna', heldRef), 'anna')).toMatchObject({
      state: 'read',
    })
  })

  it('keeps every receipt when unchanged minutes are saved (AC-4, AC-11)', async () => {
    const p = await page('leader', laterRef)
    const save = (summary: string, version: number | undefined) =>
      runSchoolAction(deps('leader'), {
        action: 'case.update',
        data: {
          slug: school.slug,
          caseId: laterId,
          seenEventId: p.seenEventId,
          expectedVersion: p.version,
          expectedSectionVersion: version,
          content: { summary },
          close: false,
        },
        handler: saveMinutesAndCloseAction,
      })
    expect(await save('Planlagt referat.', undefined)).toMatchObject({
      ok: true,
      value: { sectionVersion: 1 },
    })
    const receipt = await runSchoolAction(deps('anna'), {
      action: 'case.read',
      data: {
        slug: school.slug,
        caseId: laterId,
        receiptId: randomUUID(),
        sectionVersion: 1,
      },
      handler: confirmMinutesAction,
    })
    expect(receipt).toMatchObject({ ok: true })
    // The same content again: no new version, so Anna's receipt still names the current one.
    expect(await save('Planlagt referat.', 1)).toMatchObject({
      ok: true,
      value: { sectionVersion: undefined },
    })
    const anna = await page('anna', laterRef)
    expect(anna.receipts).toMatchObject({ minutesVersion: 1, mine: 'read' })
  })

  it('counts a participant added after the minutes as "Ikke lest" (AC-11)', async () => {
    const added = await withSchool(
      dbs.app.db,
      { userId: users.leader ?? '', slug: school.slug },
      (tx, scope) =>
        updateCase(tx, {
          caseId: laterId,
          actor: accessActor(scope),
          action: { key: 'addPerson', role: 'participant' },
          act: async (state) =>
            addPerson(
              state,
              {
                memberId: who('cato'),
                role: 'participant',
                member: await memberStatus(tx, { memberId: who('cato') }),
              },
              {
                now: new Date(),
                actor: { kind: 'member', memberId: who('leader') },
              },
            ),
        }),
    )
    expect(added).toMatchObject({ ok: true, value: { ok: true } })
    const p = await page('cato', laterRef)
    expect(receiptOf(p, 'cato')).toEqual({
      memberId: who('cato'),
      state: 'unread',
    })
    expect(receiptOf(p, 'anna')).toMatchObject({ state: 'read' })
  })
})
