import { randomUUID } from 'node:crypto'
import type { TeaListFilters } from '@gront-lys/core/cases'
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
  moveCaseAction,
  saveCaseSectionAction,
  updateCaseFieldsAction,
} from '../../../src/features/cases/actions.ts'
import { changeCasePersonAction } from '../../../src/features/cases/entry-actions.ts'
import {
  createFollowUpAction,
  followUpOptionsAction,
} from '../../../src/features/cases/follow-up-actions.ts'
import {
  myInboxAction,
  myInboxCountAction,
} from '../../../src/features/inbox/actions.ts'
import {
  createMeetingAction,
  meetingOptionsAction,
} from '../../../src/features/meetings/actions.ts'
import {
  createTeaDeviationAction,
  startTeaCorrectionAction,
  type TeaReportData,
} from '../../../src/features/tea/actions.ts'
import { listTeaDeviationsAction } from '../../../src/features/tea/list-actions.ts'
import type { TeaSectionKey } from '../../../src/features/tea/tea-sections.tsx'
import { signedInAs } from '../../support/signed-in'

// Spec 0021, build plan task 3 (AC-10 to AC-13) on the app role, under RLS: "TEA-avvik" with its
// masked report columns, the leader filters that hold for leaders only and never sort rows by a
// value the viewer cannot read, the four day chip and "Etterregistrering" as on the case page,
// "Til kontroll" in the faglig leder's inbox, and a follow up and a meeting made from the case.
// Every date comes from the test's own clock in Europe/Oslo, as the server's do.
describe.skipIf(!testEnv)(
  'the TEA deviation list and inbox (spec 0021, task 3)',
  () => {
    let dbs: TestDbs
    let fx: Fixture
    let school: { id: string; slug: string }
    const users: Record<string, string> = {}
    const members: Record<string, string> = {}
    const today = osloDay(new Date())
    // The three cases: A in class A (the deputy's `mc` area), B in class B (no area) as a historic
    // registration past its deadline, C in class T (`tractor`, outside the deputy's area).
    let refA: string
    let refB: string
    let refC: string

    function id(record: Record<string, string>, name: string): string {
      const value = record[name]
      if (!value) throw new Error(`no ${name}`)
      return value
    }

    function deps(name: string): SchoolDeps {
      return {
        db: dbs.app.db,
        resolveSession: async () => signedInAs(id(users, name)),
        logger: { warn: () => {} },
      }
    }

    async function report(
      name: string,
      details: Partial<TeaReportData>,
    ): Promise<string> {
      const answer = await runSchoolAction(deps(name), {
        action: 'case.create',
        data: {
          slug: school.slug,
          id: randomUUID(),
          category: 'not_registered',
          classCode: 'A',
          studentReference: '40213',
          trainingOn: addDays(today, -1),
          foundOn: today,
          foundWhere: 'reporting',
          registrationType: 'ordinary',
          ...details,
        },
        handler: createTeaDeviationAction,
      })
      if (!answer.ok) throw new Error(String(answer.error))
      return answer.value.reference
    }

    async function page(
      name: string,
      reference: string,
    ): Promise<CasePageData> {
      const read = await runSchoolAction(deps(name), {
        action: 'case.read',
        data: { slug: school.slug, reference },
        handler: caseByReferenceAction,
      })
      if (!read.ok) throw new Error(`${name} cannot read ${reference}`)
      return read.value
    }

    async function addAffected(reference: string, name: string) {
      const at = await page('leader', reference)
      const answer = await runSchoolAction(deps('leader'), {
        action: 'case.update',
        data: {
          slug: school.slug,
          caseId: at.caseId,
          memberId: id(members, name),
          role: 'affected' as const,
          add: true,
        },
        handler: changeCasePersonAction,
      })
      expect(answer.ok).toBe(true)
    }

    async function list(
      name: string,
      filters: Partial<TeaListFilters> & { readonly after?: number } = {},
    ) {
      const answer = await runSchoolAction(deps(name), {
        action: 'case.list',
        data: { slug: school.slug, status: 'all', ...filters },
        handler: listTeaDeviationsAction,
      })
      if (!answer.ok) throw new Error(`${name} has no list`)
      return answer.value
    }

    const refs = async (
      name: string,
      filters: Partial<TeaListFilters> & { readonly after?: number } = {},
    ) => (await list(name, filters)).rows.map((r) => r.reference)

    beforeAll(async () => {
      dbs = connectTestDbs()
      fx = createFixture(dbs.owner)
      school = await fx.school()
      for (const [name, role] of Object.entries({
        leader: 'faglig_leder',
        deputy: 'deputy_lead',
        teacher: 'teacher',
        colleague: 'teacher',
        other: 'teacher',
        office: 'office',
      })) {
        users[name] = await fx.user()
        members[name] = await fx.member({
          schoolId: school.id,
          userId: users[name],
          role,
        })
      }
      await dbs.owner.query(
        `insert into deputy_area_assignment (school_id, area, member_id, assigned_on)
       values ($1, 'mc', $2, '2026-01-01')`,
        [school.id, members.deputy],
      )
      refA = await report('teacher', {
        teacherMemberId: id(members, 'colleague'),
      })
      refB = await report('teacher', {
        classCode: 'B',
        trainingOn: addDays(today, -10),
        foundOn: addDays(today, -2),
        registrationType: 'backfill',
      })
      refC = await report('leader', {
        classCode: 'T',
        category: 'wrong_course',
        trainingOn: addDays(today, -20),
        tskReportedOn: addDays(today, -19),
        foundOn: addDays(today, -5),
        teacherMemberId: id(members, 'colleague'),
      })
      // A leader adds the teachers by hand (AC-13): the colleague on A, the deputy on C, outside
      // their area.
      await addAffected(refA, 'colleague')
      await addAffected(refC, 'deputy')
    })

    afterAll(async () => {
      await fx?.cleanup()
      await dbs?.end()
    })

    it('shows the faglig leder every TEA deviation, newest first, with the report columns, the chip and "Innmeldt" (AC-10, AC-5, AC-6)', async () => {
      const leader = await list('leader')
      expect(leader.rows.map((r) => r.reference)).toEqual([refC, refB, refA])
      expect(leader.leads).toBe(true)
      expect(leader.teachers?.map((t) => t.id)).toContain(
        id(members, 'colleague'),
      )
      const [c, b, a] = leader.rows
      expect(a).toMatchObject({
        category: 'not_registered',
        classLabel: expect.any(String),
        step: 'reported',
        dueOn: addDays(today, 3),
        chip: { kind: 'due', days: 3 },
        report: {
          studentReference: '40213',
          teacher: { memberId: id(members, 'colleague') },
          foundOn: today,
        },
        // Never reported, so "Innmeldt" follows the correction, not saved yet.
        reported: 'unknown',
      })
      expect(a?.report?.teacher?.name).toEqual(expect.any(String))
      // A historic registration past its deadline: "Etterregistrering", not red, as on its page.
      expect(b?.chip).toEqual({ kind: 'backfill', tone: 'neutral' })
      expect(b?.report?.teacher).toBeUndefined()
      // A training reported a day after it: no due date, reported in time.
      expect(c).toMatchObject({ chip: undefined, reported: 'on_time' })
      const casePage = await page('leader', refB)
      expect(casePage.teaBackfill).toBe(true)
    })

    it('shows the reporter their own reports with the elevnummer, and another teacher none (AC-10, AC-13)', async () => {
      const teacher = await list('teacher')
      expect(teacher.rows.map((r) => r.reference)).toEqual([refB, refA])
      expect(teacher.rows.map((r) => r.report?.studentReference)).toEqual([
        '40213',
        '40213',
      ])
      // The correction is no reporter's to read, so neither is "Innmeldt" for training never reported.
      expect(teacher.rows.map((r) => r.reported)).toEqual([
        undefined,
        undefined,
      ])
      expect(teacher.leads).toBe(false)
      expect(teacher.teachers).toBeUndefined()
      const other = await list('other')
      expect(other.rows).toEqual([])
      expect(other.anyVisible).toBe(false)
      expect(await refs('office')).toEqual([])
    })

    it('shows an affected teacher the row with every report column empty, and ignores the leader filters for them (AC-10, AC-13)', async () => {
      const colleague = await list('colleague')
      expect(colleague.rows.map((r) => r.reference)).toEqual([refA])
      expect(colleague.rows[0]?.report).toBeUndefined()
      expect(colleague.rows[0]?.reported).toBeUndefined()
      expect(JSON.stringify(colleague.rows)).not.toContain('40213')
      for (const filters of [
        { teacher: id(members, 'other') },
        { foundFrom: addDays(today, 1) },
        { foundThrough: addDays(today, -30) },
      ]) {
        const filtered = await list('colleague', filters)
        expect(filtered.rows).toEqual(colleague.rows)
        expect(filtered.filters).toEqual({ status: 'all' })
      }
    })

    it('filters by status, error type, teacher and found date for the faglig leder, and drops a teacher it does not offer (AC-10)', async () => {
      expect(await refs('leader', { status: 'open' })).toEqual([
        refC,
        refB,
        refA,
      ])
      expect(await refs('leader', { status: 'closed' })).toEqual([])
      expect(await refs('leader', { category: 'wrong_course' })).toEqual([refC])
      expect(
        await refs('leader', { teacher: id(members, 'colleague') }),
      ).toEqual([refC, refA])
      expect(
        await refs('leader', {
          foundFrom: addDays(today, -3),
          foundThrough: today,
        }),
      ).toEqual([refB, refA])
      expect(
        await refs('leader', { foundThrough: addDays(today, -5) }),
      ).toEqual([refC])
      // The office is no teacher the list offers: every teacher.
      const office = await list('leader', { teacher: id(members, 'office') })
      expect(office.filters.teacher).toBeUndefined()
      expect(office.rows).toHaveLength(3)
    })

    it('lets a deputy filter only the rows where they read the report: a case outside their area never matches (AC-10)', async () => {
      const deputy = await list('deputy')
      expect(deputy.rows.map((r) => r.reference)).toEqual([refC, refA])
      // C is outside the area: on it as affected, they see the row, never its report.
      expect(deputy.rows[0]?.report).toBeUndefined()
      expect(deputy.rows[1]?.report?.studentReference).toBe('40213')
      // C's teacher and found date would match, but the deputy cannot read them, so C stays out.
      expect(
        await refs('deputy', { teacher: id(members, 'colleague') }),
      ).toEqual([refA])
      expect(await refs('deputy', { foundFrom: addDays(today, -6) })).toEqual([
        refA,
      ])
      expect(
        await refs('deputy', { foundThrough: addDays(today, -5) }),
      ).toEqual([])
      // "Vis flere" sends the applied filters back with `after`, and the next page holds them to
      // the same rows: from after C on, still only A.
      const afterC = Number(refC.split('-')[1]) + 1
      expect(
        await refs('deputy', {
          teacher: id(members, 'colleague'),
          after: afterC,
        }),
      ).toEqual([refA])
      expect(
        await refs('deputy', {
          foundFrom: addDays(today, -6),
          after: Number(refB.split('-')[1]),
        }),
      ).toEqual([refA])
    })

    it('makes a follow up and a meeting from the case for a leader of it, never for the reporter (AC-12)', async () => {
      const a = await page('leader', refA)
      expect(a.canSpawn).toBe(true)
      expect(a.canEscalate).toBe(true)
      expect((await page('teacher', refA)).canSpawn).toBe(false)
      const followUp = await runSchoolAction(deps('leader'), {
        action: 'case.create',
        data: { slug: school.slug, sourceCaseId: a.caseId },
        handler: followUpOptionsAction,
      })
      expect(followUp).toMatchObject({
        ok: true,
        value: {
          source: {
            reference: refA,
            affectedMemberIds: [id(members, 'colleague')],
          },
        },
      })
      // The prefill names the case by its title, which never holds the elevnummer.
      expect(JSON.stringify(followUp)).not.toContain('40213')
      expect(
        await runSchoolAction(deps('teacher'), {
          action: 'case.create',
          data: { slug: school.slug, sourceCaseId: a.caseId },
          handler: followUpOptionsAction,
        }),
      ).toEqual({ ok: false, error: 'forbidden' })
      const made = await runSchoolAction(deps('leader'), {
        action: 'case.create',
        data: {
          slug: school.slug,
          id: randomUUID(),
          title: 'Rutine for innmelding',
          ownerMemberId: id(members, 'leader'),
          dueOn: '2099-06-01',
          sourceCaseId: a.caseId,
        },
        handler: createFollowUpAction,
      })
      expect(made.ok).toBe(true)
      const meetingOptions = await runSchoolAction(deps('leader'), {
        action: 'case.create',
        data: { slug: school.slug, sourceCaseId: a.caseId },
        handler: meetingOptionsAction,
      })
      expect(meetingOptions).toMatchObject({
        ok: true,
        value: {
          source: {
            reference: refA,
            participantMemberIds: [id(members, 'colleague')],
          },
        },
      })
      const meeting = await runSchoolAction(deps('leader'), {
        action: 'case.create',
        data: {
          slug: school.slug,
          id: randomUUID(),
          title: 'TEA-avvik tatt opp',
          category: 'escalated_deviation',
          participantMemberIds: [id(members, 'colleague')],
          dueOn: '2099-03-02',
          startsAt: '09:00',
          durationMinutes: 60,
          classCode: undefined,
          agenda: [],
          sourceCaseId: a.caseId,
        },
        handler: createMeetingAction,
      })
      expect(meeting.ok).toBe(true)
      const links = (await page('leader', refA)).links
      expect(links.map((l) => l.type).sort()).toEqual(['follow_up', 'meeting'])
    })

    async function inbox(name: string) {
      const answer = await runSchoolAction(deps(name), {
        action: 'case.list',
        data: { slug: school.slug },
        handler: myInboxAction,
      })
      if (!answer.ok) throw new Error(`${name} has no inbox`)
      const count = await runSchoolAction(deps(name), {
        action: 'case.list',
        data: { slug: school.slug },
        handler: myInboxCountAction,
      })
      // The nav count is Neste's length, on the same rule as the list (spec 0032, AC-10).
      expect(count).toEqual({
        ok: true,
        value: {
          count: nesteCount(answer.value.items, undefined, answer.value.now),
        },
      })
      return answer.value.items.filter((i) => i.kind === 'tea_deviation')
    }

    async function save(
      name: string,
      reference: string,
      key: TeaSectionKey,
      content: Record<string, unknown>,
    ) {
      const at = await page(name, reference)
      const version = {
        triage: at.teaTriage,
        investigation: at.teaInvestigation,
        correction: at.teaCorrection,
        notification: at.teaNotification,
      }[key as 'triage']?.version
      const answer = await runSchoolAction(deps(name), {
        action: 'case.update',
        data: {
          slug: school.slug,
          caseId: at.caseId,
          seenEventId: at.seenEventId,
          key,
          content,
          expectedSectionVersion: version,
        },
        handler: saveCaseSectionAction,
      })
      expect(answer.ok).toBe(true)
    }

    async function move(name: string, reference: string, to: string) {
      const at = await page(name, reference)
      const answer = await runSchoolAction(deps(name), {
        action: 'case.update',
        data: {
          slug: school.slug,
          caseId: at.caseId,
          seenEventId: at.seenEventId,
          expectedVersion: at.version,
          to,
        },
        handler: moveCaseAction,
      })
      expect(answer.ok).toBe(true)
    }

    it('words the inbox chip as the case page and the list do: "Etterregistrering" for the historic registration (AC-11, AC-5)', async () => {
      const leader = await inbox('leader')
      const b = leader.find((i) => i.reference === refB)
      expect(b).toMatchObject({
        badge: { kind: 'backfill', tone: 'neutral' },
        group: 'venter',
        action: 'vurder',
      })
      expect(leader.find((i) => i.reference === refA)?.badge).toMatchObject({
        kind: 'due',
        days: 3,
      })
      // Never the elevnummer: an inbox row carries the title only.
      expect(JSON.stringify(leader)).not.toContain('40213')
      // The reporter gets no inbox item.
      expect(await inbox('teacher')).toEqual([])
    })

    it('puts a case at "Til faglig leder" in the faglig leder’s inbox as "Til kontroll", even when a deputy owns it (AC-11)', async () => {
      // The deputy takes A over and works it to the check.
      const at = await page('leader', refA)
      expect(
        (
          await runSchoolAction(deps('leader'), {
            action: 'case.update',
            data: {
              slug: school.slug,
              caseId: at.caseId,
              expectedVersion: at.version,
              fields: { ownerMemberId: id(members, 'deputy') },
            },
            handler: updateCaseFieldsAction,
          })
        ).ok,
      ).toBe(true)
      // The deputy hands the fix to the office (spec 0035, AC-2), whose I dag shows it (AC-5).
      const started = await page('deputy', refA)
      expect(
        (
          await runSchoolAction(deps('deputy'), {
            action: 'case.update',
            data: {
              slug: school.slug,
              caseId: started.caseId,
              seenEventId: started.seenEventId,
              expectedVersion: started.version,
              correctorMemberId: id(members, 'office'),
            },
            handler: startTeaCorrectionAction,
          })
        ).ok,
      ).toBe(true)
      expect(
        (await inbox('office')).find((i) => i.reference === refA),
      ).toMatchObject({
        // Grouped by its four day due date, like every TEA deviation.
        group: 'snart',
        reason: { kind: 'tea_correct' },
        action: 'skriv',
      })
      await save('office', refA, 'correction', {
        action: 'Meldt inn i TSK.',
        registeredOn: today,
      })
      await move('office', refA, 'verifying')
      // Off the case once it moves on (AC-4).
      expect(await inbox('office')).toEqual([])
      await expect(page('office', refA)).rejects.toThrow()
      const leader = await inbox('leader')
      expect(leader.find((i) => i.reference === refA)).toMatchObject({
        group: 'kontroll',
        badge: { kind: 'for_control' },
        reason: { kind: 'for_control' },
        action: 'kontroller',
      })
      // The deputy who owns it keeps it as their own, not as theirs to check.
      expect(
        (await inbox('deputy')).find((i) => i.reference === refA),
      ).toMatchObject({ action: 'behandle' })
      expect(await inbox('teacher')).toEqual([])
      // On the list the correction now gives "Innmeldt", and the due date is gone.
      const row = (await list('leader')).rows.find((r) => r.reference === refA)
      expect(row).toMatchObject({
        step: 'verifying',
        reported: 'on_time',
        chip: undefined,
      })
    })
  },
)
