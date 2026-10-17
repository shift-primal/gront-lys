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
  saveDeviationSectionAction,
} from '../../../src/features/cases/actions.ts'
import { addDeviationEntryAction } from '../../../src/features/cases/entry-actions.ts'
import { createMeetingAction } from '../../../src/features/meetings/actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0020, AC-3 to AC-5 on the app role, under RLS: a meeting's agenda (made at create with the
// form's ids), decisions, minutes and the private leader note, through spec 0018's section and
// entry server functions. Who reads and writes each, an unchanged save that writes nothing, and a
// leader note that an office organiser and the participants never see a trace of.
describe.skipIf(!testEnv)('the meeting sections on the app role', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  const users: Record<string, string> = {}
  const members: Record<string, string> = {}
  const meetingId = randomUUID()
  const itemA = randomUUID()
  const itemB = randomUUID()
  let reference: string

  function who(record: Record<string, string>, name: string): string {
    const value = record[name]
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

  // An office organiser's staff meeting with the teacher, and an agenda from the form (AC-3).
  function createStaffMeeting() {
    return runSchoolAction(deps('office'), {
      action: 'case.create',
      data: {
        slug: school.slug,
        id: meetingId,
        title: 'Personalmøte 02.03.2099',
        category: 'all_staff',
        participantMemberIds: [who(members, 'teacher')],
        dueOn: '2099-03-02',
        startsAt: '09:00',
        durationMinutes: 60,
        classCode: undefined,
        agenda: [
          { id: itemA, text: 'Informasjon', ownerMemberId: undefined },
          {
            id: itemB,
            text: 'Saker',
            ownerMemberId: who(members, 'teacher'),
          },
        ],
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
      other: 'teacher',
    })) {
      users[name] = await fx.user()
      members[name] = await fx.member({
        schoolId: school.id,
        userId: users[name],
        role,
      })
    }
    const created = await createStaffMeeting()
    if (!created.ok) throw new Error('office creates the meeting')
    reference = created.value.reference
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  async function page(name: string): Promise<CasePageData> {
    const read = await runSchoolAction(deps(name), {
      action: 'case.read',
      data: { slug: school.slug, reference },
      handler: caseByReferenceAction,
    })
    if (!read.ok) throw new Error(`${name} cannot read ${reference}`)
    return read.value
  }

  function saveDoc(
    name: string,
    key: 'agenda' | 'minutes' | 'leader_note',
    content: Record<string, unknown>,
    expectedSectionVersion?: number,
  ) {
    return runSchoolAction(deps(name), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId: meetingId,
        key,
        content,
        expectedSectionVersion,
      },
      handler: saveDeviationSectionAction,
    })
  }

  function decide(
    name: string,
    content: Record<string, unknown>,
    correctsEventId?: string,
  ) {
    const id = randomUUID()
    return runSchoolAction(deps(name), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId: meetingId,
        id,
        key: 'decisions',
        content,
        correctsEventId,
      },
      handler: addDeviationEntryAction,
    })
  }

  async function sectionEvents(key: string): Promise<number> {
    const { rows } = await dbs.owner.query<{ n: string }>(
      `select count(*) as n from case_event
       where case_id = $1 and kind = 'section_saved' and section_key = $2`,
      [meetingId, key],
    )
    return Number(rows[0]?.n)
  }

  it('saves the agenda the form sent with its ids, and a repeated create writes it once (AC-3, AC-4)', async () => {
    const office = await page('office')
    expect(office.agenda?.content?.items).toEqual([
      { id: itemA, text: 'Informasjon' },
      { id: itemB, text: 'Saker', ownerMemberId: who(members, 'teacher') },
    ])
    expect(office.agenda?.canSave).toBe(true)
    expect(office.agendaOwnerOptions?.map((o) => o.id).sort()).toEqual(
      [who(members, 'office'), who(members, 'teacher')].sort(),
    )
    expect(await createStaffMeeting()).toEqual({
      ok: true,
      value: { reference },
    })
    expect(await sectionEvents('agenda')).toBe(1)
    // The participant reads it and may not change it.
    const teacher = await page('teacher')
    expect(teacher.agenda?.content?.items).toHaveLength(2)
    expect(teacher.agenda?.canSave).toBe(false)
    expect(teacher.agendaOwnerOptions).toBeUndefined()
  })

  it('lets the organiser reorder and edit the agenda, keeping the ids, but not name someone off the meeting', async () => {
    const version = (await page('office')).agenda?.version
    expect(
      await saveDoc(
        'office',
        'agenda',
        {
          items: [
            { id: itemB, text: 'Saker og spørsmål' },
            { id: itemA, text: 'Informasjon' },
          ],
        },
        version,
      ),
    ).toMatchObject({ ok: true })
    expect(
      (await page('teacher')).agenda?.content?.items.map((i) => i.id),
    ).toEqual([itemB, itemA])
    expect(
      await saveDoc(
        'office',
        'agenda',
        {
          items: [
            {
              id: itemA,
              text: 'Informasjon',
              ownerMemberId: who(members, 'other'),
            },
          ],
        },
        (version ?? 0) + 1,
      ),
    ).toEqual({ ok: false, error: 'invalid_content' })
    expect(
      await saveDoc('teacher', 'agenda', { items: [] }, (version ?? 0) + 1),
    ).toEqual({ ok: false, error: 'forbidden' })
  })

  it('saves the minutes for the organiser, shows them to the participant, and writes nothing for the same minutes again (AC-4)', async () => {
    const minutes = {
      summary: 'Vi gikk gjennom rutinene',
      conclusion: 'Ny rutine',
    }
    const first = await saveDoc('office', 'minutes', minutes)
    expect(first).toEqual({ ok: true, value: { sectionVersion: 1 } })
    const teacher = await page('teacher')
    expect(teacher.minutes).toEqual({
      version: 1,
      content: minutes,
      canSave: false,
    })
    expect(await saveDoc('teacher', 'minutes', minutes, 1)).toEqual({
      ok: false,
      error: 'forbidden',
    })
    // The same content again, its keys in another order: no event and no new version.
    expect(
      await saveDoc(
        'office',
        'minutes',
        { conclusion: 'Ny rutine', summary: 'Vi gikk gjennom rutinene' },
        1,
      ),
    ).toEqual({ ok: true, value: { sectionVersion: undefined } })
    expect(await sectionEvents('minutes')).toBe(1)
    expect((await page('office')).minutes?.version).toBe(1)
    // A real change is version 2.
    expect(
      await saveDoc(
        'office',
        'minutes',
        { ...minutes, mainPoints: 'Punkt' },
        1,
      ),
    ).toEqual({ ok: true, value: { sectionVersion: 2 } })
  })

  it('records decisions, each saying whether it needs a follow up, and corrects one with a new entry (AC-4)', async () => {
    const added = await decide('office', {
      text: 'Alle bruker den nye sjekklisten',
      needsFollowUp: true,
    })
    if (!added.ok) throw new Error('office adds a decision')
    const decisions = (await page('teacher')).entrySections.find(
      (s) => s.key === 'decisions',
    )
    expect(decisions).toMatchObject({ readsAll: true, canAdd: false })
    expect(decisions?.entries).toMatchObject([
      { text: 'Alle bruker den nye sjekklisten', needsFollowUp: true },
    ])
    const corrected = await decide(
      'office',
      { text: 'Alle bruker den nye sjekklisten', needsFollowUp: false },
      added.value.id,
    )
    expect(corrected.ok).toBe(true)
    const after = (await page('office')).entrySections.find(
      (s) => s.key === 'decisions',
    )
    expect(after?.canAdd).toBe(true)
    expect(after?.entries.map((e) => e.needsFollowUp).sort()).toEqual([
      false,
      true,
    ])
    expect(
      after?.entries.find((e) => e.correctsEventId === added.value.id)
        ?.needsFollowUp,
    ).toBe(false)
    expect(
      await decide('teacher', { text: 'Ikke mitt', needsFollowUp: false }),
    ).toEqual({ ok: false, error: 'forbidden' })
  })

  it('keeps the leader note to the faglig leder, with no trace for the office organiser or the participant (AC-5)', async () => {
    expect((await page('leader')).leaderNote).toEqual({
      version: undefined,
      content: undefined,
      canSave: true,
    })
    expect(
      await saveDoc('leader', 'leader_note', { text: 'Privat merknad' }),
    ).toEqual({ ok: true, value: { sectionVersion: 1 } })
    const leader = await page('leader')
    expect(leader.leaderNote?.content).toEqual({ text: 'Privat merknad' })
    expect(
      leader.events.some(
        (e) => e.kind === 'section_saved' && e.sectionKey === 'leader_note',
      ),
    ).toBe(true)

    for (const name of ['office', 'teacher']) {
      const seen = await page(name)
      expect(seen.leaderNote, name).toBeUndefined()
      expect(
        seen.events.some((e) => e.sectionKey === 'leader_note'),
        name,
      ).toBe(false)
      expect(JSON.stringify(seen), name).not.toContain('leader_note')
      expect(JSON.stringify(seen), name).not.toContain('Privat merknad')
      expect(
        await saveDoc(name, 'leader_note', { text: 'Forsøk' }, 1),
        name,
      ).toEqual({ ok: false, error: 'forbidden' })
    }
    expect(await sectionEvents('leader_note')).toBe(1)
  })
})
