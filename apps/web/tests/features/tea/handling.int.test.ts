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
  updateCaseFieldsAction,
} from '../../../src/features/cases/actions.ts'
import {
  addCaseEntryAction,
  shareCaseEntryAction,
} from '../../../src/features/cases/entry-actions.ts'
import {
  createTeaDeviationAction,
  startTeaCorrectionAction,
  type TeaReportData,
} from '../../../src/features/tea/actions.ts'
import type { TeaSectionKey } from '../../../src/features/tea/tea-sections.tsx'
import { signedInAs } from '../../support/signed-in'

// Spec 0021, build plan task 2 (AC-6, AC-7, AC-9, with AC-13's hidden reasons), on the short path
// of spec 0035, on the app role, under RLS: a deputy lead for the class's area hands the TSK fix to
// the teacher who held the lesson, who reads the report and writes the fix only while it is theirs;
// the check in TEA, the close and the final report by the faglig leder only, a send back and a
// reopen that need the fix saved again, the late flags computed by the server, the cases still at
// an old step, and what the reporter reads at the end. Dates come from the test's own clock in Europe/Oslo, as the server's do; the
// database clock decides nothing here.
describe.skipIf(!testEnv)(
  'handling a TEA deviation (spec 0021, task 2)',
  () => {
    let dbs: TestDbs
    let fx: Fixture
    let school: { id: string; slug: string }
    const users: Record<string, string> = {}
    const members: Record<string, string> = {}
    const today = osloDay(new Date())
    // Three days ago: within the four days, so a correction today is on time.
    const trainingOn = addDays(today, -3)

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
        deputy: 'deputy_lead',
        teacher: 'teacher',
        // Held the lesson, and fixes it in TSK (spec 0035).
        holder: 'teacher',
        office: 'office',
      })) {
        users[name] = await fx.user()
        members[name] = await fx.member({
          schoolId: school.id,
          userId: users[name],
          role,
        })
      }
      // Class A is in the `mc` area, which the deputy leads.
      await dbs.owner.query(
        `insert into deputy_area_assignment (school_id, area, member_id, assigned_on)
       values ($1, 'mc', $2, '2026-01-01')`,
        [school.id, members.deputy],
      )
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

    async function reported(overrides: Partial<TeaReportData> = {}) {
      const answer = await runSchoolAction(deps('teacher'), {
        action: 'case.create',
        data: {
          slug: school.slug,
          id: randomUUID(),
          category: 'not_registered',
          classCode: 'A',
          studentReference: '40213',
          trainingOn,
          foundOn: today,
          foundWhere: 'reporting',
          registrationType: 'ordinary',
          ...overrides,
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

    const versionOf = (at: CasePageData, key: TeaSectionKey) =>
      ({
        report: at.teaReport,
        triage: at.teaTriage,
        investigation: at.teaInvestigation,
        correction: at.teaCorrection,
        notification: at.teaNotification,
        verification: at.teaVerification,
      })[key]?.version

    async function save(
      name: string,
      reference: string,
      key: TeaSectionKey,
      content: Record<string, unknown>,
    ) {
      const at = await page(name, reference)
      return runSchoolAction(deps(name), {
        action: 'case.update',
        data: {
          slug: school.slug,
          caseId: at.caseId,
          seenEventId: at.seenEventId,
          key,
          content,
          expectedSectionVersion: versionOf(at, key),
        },
        handler: saveCaseSectionAction,
      })
    }

    async function move(
      name: string,
      reference: string,
      to: string,
      reason?: string,
    ) {
      const at = await page(name, reference)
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

    async function entry(name: string, reference: string, share?: boolean) {
      const at = await page(name, reference)
      return runSchoolAction(deps(name), {
        action: 'case.update',
        data: {
          slug: school.slug,
          caseId: at.caseId,
          seenEventId: at.seenEventId,
          id: randomUUID(),
          key: 'final_report',
          content: { text: 'Rettet i TSK og kontrollert i TEA.' },
          share,
        },
        handler: addCaseEntryAction,
      })
    }

    const triage = { isTeaError: true, text: 'Timen mangler i TSK.' }
    const investigation = { cause: 'human_error', text: 'Glemt etter timen.' }
    const correction = { action: 'Meldt inn i TSK.', registeredOn: today }
    const notification = {
      decision: 'not_reportable',
      reason: 'Rettet innen fire dager.',
    }
    const verification = (result: string) => ({ checkedOn: today, result })

    // "Start retting" or "Send tilbake" (spec 0035, AC-2) as `name`, naming `corrector`.
    async function start(
      name: string,
      reference: string,
      corrector: string,
      reason?: string,
    ) {
      const at = await page(name, reference)
      return runSchoolAction(deps(name), {
        action: 'case.update',
        data: {
          slug: school.slug,
          caseId: at.caseId,
          seenEventId: at.seenEventId,
          expectedVersion: at.version,
          correctorMemberId: id(members, corrector),
          reason,
        },
        handler: startTeaCorrectionAction,
      })
    }

    async function reads(name: string, reference: string) {
      return (
        await runSchoolAction(deps(name), {
          action: 'case.read',
          data: { slug: school.slug, reference },
          handler: caseByReferenceAction,
        })
      ).ok
    }

    // The short path to `verifying` as `name`, fixing it themselves.
    async function toVerifying(name: string, reference: string) {
      expect((await start(name, reference, name)).ok).toBe(true)
      expect((await save(name, reference, 'correction', correction)).ok).toBe(
        true,
      )
      expect((await move(name, reference, 'verifying')).ok).toBe(true)
    }

    // An open case from before spec 0035, put at an old step as the owner role.
    async function atOldStep(reference: string, step: string) {
      const at = await page('leader', reference)
      await dbs.owner.query(
        `update case_file set step = $1, stage = 'in_progress' where id = $2`,
        [step, at.caseId],
      )
    }

    it('lets a deputy hand the fix to the teacher who held the lesson, and only the faglig leder verify, close and write the final report (AC-7, AC-9; spec 0035, AC-2 to AC-6)', async () => {
      const reference = await reported({
        teacherMemberId: id(members, 'holder'),
      })
      let deputy = await page('deputy', reference)
      // No section is needed to start, and "Start retting" offers the teacher who held it.
      expect(deputy.offered.moves).toEqual([
        { to: 'correcting', stage: 'in_progress', needsReason: false },
      ])
      expect(deputy.teaCorrectors?.startWith).toBe(id(members, 'holder'))
      expect(deputy.teaCorrectors?.options.map((o) => o.id)).toEqual(
        expect.arrayContaining([
          id(members, 'holder'),
          id(members, 'office'),
          id(members, 'leader'),
        ]),
      )
      expect(deputy.dueOn).toBe(addDays(trainingOn, 4))
      expect(await reads('holder', reference)).toBe(false)

      expect((await start('deputy', reference, 'holder')).ok).toBe(true)

      // The holder reads the report and the fix, nothing else of the handling, and only their own
      // place (AC-4).
      let holder = await page('holder', reference)
      expect(holder.step).toBe('correcting')
      expect(holder.teaReport?.content?.studentReference).toBe('40213')
      expect(holder.teaReport?.canSave).toBe(false)
      expect(holder.teaCorrection?.canSave).toBe(true)
      expect(holder.teaTriage).toBe(undefined)
      expect(holder.teaInvestigation).toBe(undefined)
      expect(holder.teaNotification).toBe(undefined)
      expect(holder.people).toEqual([
        { memberId: id(members, 'holder'), role: 'corrector' },
      ])
      expect(holder.offered.case).not.toContain('cancel')
      expect(holder.offered.moves).toEqual([
        expect.objectContaining({
          to: 'verifying',
          missingSection: 'correction',
        }),
      ])
      // Leaving `correcting` needs the correction (AC-7).
      expect(await move('holder', reference, 'verifying')).toEqual({
        ok: false,
        error: 'section_required',
      })
      // The timing a client sends is dropped and computed again (AC-6).
      expect(
        (
          await save('holder', reference, 'correction', {
            ...correction,
            correctionTiming: 'late',
            registeredByMemberId: id(members, 'holder'),
            studentRecordUpdated: true,
          })
        ).ok,
      ).toBe(true)
      holder = await page('holder', reference)
      expect(holder.teaCorrection?.content).toMatchObject({
        correctionTiming: 'on_time',
        registeredByMemberId: id(members, 'holder'),
        studentRecordUpdated: true,
      })
      // The correction ends the four day due date (AC-5).
      expect(holder.dueOn).toBe(undefined)
      expect((await move('holder', reference, 'verifying')).ok).toBe(true)
      // Sent on, the holder is off the case and reads nothing of it.
      expect(await reads('holder', reference)).toBe(false)

      // At `verifying` only the faglig leder moves, cancels, checks and writes the final report;
      // the deputy may still add the cause and the varsling.
      deputy = await page('deputy', reference)
      expect(deputy.offered.moves).toEqual([])
      expect(deputy.offered.case).not.toContain('cancel')
      expect(deputy.teaVerification?.canSave).toBe(false)
      expect(deputy.teaInvestigation?.canSave).toBe(true)
      expect(deputy.teaNotification?.canSave).toBe(true)
      expect(deputy.teaSuggestions).toBe(undefined)
      expect(await move('deputy', reference, 'closed')).toEqual({
        ok: false,
        error: 'forbidden',
      })
      expect(
        await move('deputy', reference, 'cancel', 'Ikke en feil.'),
      ).toEqual({
        ok: false,
        error: 'forbidden',
      })
      expect(await start('deputy', reference, 'holder', 'Feil.')).toEqual({
        ok: false,
        error: 'forbidden',
      })
      expect(
        await save(
          'deputy',
          reference,
          'verification',
          verification('correct'),
        ),
      ).toEqual({ ok: false, error: 'forbidden' })
      expect(await entry('deputy', reference)).toEqual({
        ok: false,
        error: 'forbidden',
      })
      expect(
        (await save('deputy', reference, 'investigation', investigation)).ok,
      ).toBe(true)

      // Still wrong in TEA: no close, only a send back with a reason (AC-7).
      expect(
        (
          await save(
            'leader',
            reference,
            'verification',
            verification('still_wrong'),
          )
        ).ok,
      ).toBe(true)
      expect(await move('leader', reference, 'closed')).toEqual({
        ok: false,
        error: 'verification_failed',
      })
      const leader = await page('leader', reference)
      expect(leader.offered.moves.find((m) => m.to === 'closed')?.blocked).toBe(
        'verification_failed',
      )
      expect(await start('leader', reference, 'holder')).toEqual({
        ok: false,
        error: 'reason_required',
      })
      const sendBack = 'Timen står fortsatt på feil trinn.'
      expect((await start('leader', reference, 'holder', sendBack)).ok).toBe(
        true,
      )

      // After the send back the old correction does not carry the move; saving it again does, even
      // unchanged.
      holder = await page('holder', reference)
      expect(holder.offered.moves).toEqual([
        expect.objectContaining({
          to: 'verifying',
          missingSection: 'correction',
        }),
      ])
      const resaved = await save('holder', reference, 'correction', correction)
      // The first save was version 1; this re-save after the send back writes version 2.
      expect(resaved.ok && resaved.value.sectionVersion).toBe(2)
      expect((await move('holder', reference, 'verifying')).ok).toBe(true)

      // The old "still wrong" check does not close it; a new one does.
      expect(await move('leader', reference, 'closed')).toEqual({
        ok: false,
        error: 'verification_failed',
      })
      expect(
        (
          await save(
            'leader',
            reference,
            'verification',
            verification('correct'),
          )
        ).ok,
      ).toBe(true)
      expect((await move('leader', reference, 'closed')).ok).toBe(true)

      // The final report on the closed case, shared with the reporter (AC-9).
      const closed = await page('leader', reference)
      const report = closed.entrySections.find((s) => s.key === 'final_report')
      expect(report).toMatchObject({
        canAdd: true,
        canShare: true,
        shareTo: 'reporter',
      })
      expect((await entry('leader', reference, true)).ok).toBe(true)
      expect((await entry('leader', reference)).ok).toBe(true)

      // The reporter: the spine, the report, the shared entry; no handling, no reasons (AC-3, AC-13).
      const mine = await page('teacher', reference)
      expect(mine.step).toBe('closed')
      expect(mine.teaReport?.content?.studentReference).toBe('40213')
      expect(mine.teaInvestigation).toBe(undefined)
      expect(mine.teaCorrection).toBe(undefined)
      expect(mine.teaNotification).toBe(undefined)
      expect(mine.teaVerification).toBe(undefined)
      const shared = mine.entrySections.find((s) => s.key === 'final_report')
      expect(shared?.readsAll).toBe(false)
      expect(shared?.canAdd).toBe(false)
      expect(shared?.entries.map((e) => e.text)).toEqual([
        'Rettet i TSK og kontrollert i TEA.',
      ])
      const back = mine.events.find(
        (e) => e.kind === 'step_changed' && e.from === 'verifying',
      )
      expect(back?.reason).toBe(undefined)
      expect(back?.reasonHidden).toBe(true)
      // Of the sections, only the report's lines and the one shared final report entry show.
      expect(
        mine.events
          .filter(
            (e) => e.sectionKey !== undefined && e.sectionKey !== 'report',
          )
          .map((e) => [e.kind, e.sectionKey]),
      ).toEqual([['entry_added', 'final_report']])
      // The deputy reads the report but never shares it.
      const theirs = await page('deputy', reference)
      expect(
        theirs.entrySections.find((s) => s.key === 'final_report'),
      ).toMatchObject({ readsAll: true, canAdd: false, canShare: false })
    })

    it('closes a plain case in three moves, and suggests the parts a case needs (spec 0035, AC-6)', async () => {
      const plain = await reported()
      await toVerifying('leader', plain)
      expect((await page('leader', plain)).teaSuggestions).toEqual({})
      expect((await move('leader', plain, 'closed')).ok).toBe(true)

      // Found by Statens vegvesen: the cause and the check in TEA are suggested until saved.
      const svv = await reported({ foundWhere: 'svv_notice' })
      await toVerifying('leader', svv)
      expect((await page('leader', svv)).teaSuggestions).toEqual({
        cause: 'svv_notice',
        check: 'svv_notice',
      })
      expect(
        (await save('leader', svv, 'investigation', investigation)).ok,
      ).toBe(true)
      expect((await page('leader', svv)).teaSuggestions).toEqual({
        check: 'svv_notice',
      })

      // The same teacher held the lesson of an earlier case: the cause, never the other case.
      const holder = { teacherMemberId: id(members, 'holder') }
      const repeat = await reported(holder)
      await toVerifying('leader', repeat)
      const suggested = await page('leader', repeat)
      expect(suggested.teaSuggestions).toEqual({ cause: 'repeat' })
      const wrongStudent = await reported({ category: 'wrong_student' })
      await toVerifying('leader', wrongStudent)
      expect((await page('leader', wrongStudent)).teaSuggestions).toEqual({
        check: 'wrong_student',
      })
    })

    it('finishes a case still at an old step (spec 0035, AC-1)', async () => {
      // At `notifying`: the varsling, then the faglig leder closes it.
      const notifying = await reported()
      await atOldStep(notifying, 'notifying')
      expect((await page('deputy', notifying)).offered.moves).toEqual([
        expect.objectContaining({
          to: 'verifying',
          missingSection: 'notification',
        }),
      ])
      expect(
        (await save('deputy', notifying, 'notification', notification)).ok,
      ).toBe(true)
      expect((await move('deputy', notifying, 'verifying')).ok).toBe(true)
      expect((await move('leader', notifying, 'closed')).ok).toBe(true)

      // At `investigating`: the cause, then "Start retting".
      const investigating = await reported()
      await atOldStep(investigating, 'investigating')
      expect(await start('deputy', investigating, 'office')).toEqual({
        ok: false,
        error: 'section_required',
      })
      expect(
        (await save('deputy', investigating, 'investigation', investigation))
          .ok,
      ).toBe(true)
      expect((await start('deputy', investigating, 'office')).ok).toBe(true)
      expect((await page('office', investigating)).step).toBe('correcting')
    })

    it('reopens at the start, and only the faglig leder reopens from the check (AC-1, AC-7; spec 0035)', async () => {
      // Cancelled when reported: back to `reported`, ready for "Start retting".
      const early = await reported()
      expect((await move('deputy', early, 'cancel', 'Meldt dobbelt.')).ok).toBe(
        true,
      )
      expect((await move('deputy', early, 'reopen', 'Var riktig.')).ok).toBe(
        true,
      )
      const reopened = await page('deputy', early)
      expect(reopened.step).toBe('reported')
      expect(reopened.offered.moves.map((m) => m.to)).toEqual(['correcting'])

      // Cancelled while someone fixes it: back to `reported`, and the corrector is off it.
      const fixing = await reported()
      expect((await start('deputy', fixing, 'office')).ok).toBe(true)
      expect((await move('deputy', fixing, 'cancel', 'Feil skole.')).ok).toBe(
        true,
      )
      expect((await move('deputy', fixing, 'reopen', 'Riktig skole.')).ok).toBe(
        true,
      )
      expect((await page('deputy', fixing)).step).toBe('reported')

      // Closed from `verifying`: only the faglig leder reopens, to `reported`, and a new fix is
      // needed before it can be sent on again.
      const done = await reported()
      await toVerifying('deputy', done)
      expect((await move('leader', done, 'closed')).ok).toBe(true)
      expect((await page('deputy', done)).offered.case).not.toContain('reopen')
      expect(await move('deputy', done, 'reopen', 'Ny feil i TEA.')).toEqual({
        ok: false,
        error: 'forbidden',
      })
      expect((await move('leader', done, 'reopen', 'Ny feil i TEA.')).ok).toBe(
        true,
      )
      expect((await page('deputy', done)).step).toBe('reported')
      expect((await start('deputy', done, 'deputy')).ok).toBe(true)
      expect(
        (await page('deputy', done)).offered.moves[0]?.missingSection,
      ).toBe('correction')

      // Cancelled at `verifying` by the faglig leder: a deputy may not reopen it either.
      const cancelled = await reported()
      await toVerifying('deputy', cancelled)
      expect(
        (await move('leader', cancelled, 'cancel', 'Ikke en TEA-feil.')).ok,
      ).toBe(true)
      expect(await move('deputy', cancelled, 'reopen', 'Likevel.')).toEqual({
        ok: false,
        error: 'forbidden',
      })
      // A final report is never written on a cancelled case.
      expect(await entry('leader', cancelled)).toEqual({
        ok: false,
        error: 'section_closed',
      })
    })

    it('refuses to start the correction for a triage that found no TEA error (AC-7)', async () => {
      const reference = await reported()
      expect(
        (
          await save('deputy', reference, 'triage', {
            isTeaError: false,
            text: 'Gjelder ikke TSK.',
          })
        ).ok,
      ).toBe(true)
      expect(await start('deputy', reference, 'office')).toEqual({
        ok: false,
        error: 'triage_not_tea',
      })
      expect((await page('deputy', reference)).offered.moves[0]?.blocked).toBe(
        'triage_not_tea',
      )
    })

    it('stores the report timing from the dates, and refuses "Ikke meldt inn" on a reported training (AC-6)', async () => {
      const longAgo = addDays(today, -10)
      const late = await reported({
        category: 'wrong_date',
        trainingOn: longAgo,
        tskReportedOn: addDays(longAgo, 5),
      })
      const onTime = await reported({
        category: 'wrong_date',
        trainingOn: longAgo,
        tskReportedOn: addDays(longAgo, 4),
      })
      const unknown = await reported({ category: 'wrong_date' })
      expect(
        (await page('deputy', late)).teaReport?.content?.reportTiming,
      ).toBe('late')
      expect(
        (await page('deputy', onTime)).teaReport?.content?.reportTiming,
      ).toBe('on_time')
      expect(
        (await page('deputy', unknown)).teaReport?.content?.reportTiming,
      ).toBe('unknown')

      const at = await page('deputy', late)
      expect(
        await runSchoolAction(deps('deputy'), {
          action: 'case.update',
          data: {
            slug: school.slug,
            caseId: at.caseId,
            seenEventId: at.seenEventId,
            expectedVersion: at.version,
            fields: { category: 'not_registered' },
          },
          handler: updateCaseFieldsAction,
        }),
      ).toEqual({ ok: false, error: 'tsk_date_not_allowed' })
    })

    it('shares and unshares a final report entry, the faglig leder only (AC-9)', async () => {
      const reference = await reported()
      await toVerifying('deputy', reference)
      // Written at `verifying` too, before the close.
      expect((await entry('leader', reference)).ok).toBe(true)
      const at = await page('leader', reference)
      const written = at.entrySections.find((s) => s.key === 'final_report')
        ?.entries[0]
      if (!written) throw new Error('no entry')
      const share = (name: string, shared: boolean) =>
        runSchoolAction(deps(name), {
          action: 'case.update',
          data: {
            slug: school.slug,
            caseId: at.caseId,
            key: 'final_report',
            entryEventId: written.id,
            shared,
          },
          handler: shareCaseEntryAction,
        })
      expect(await share('deputy', true)).toEqual({
        ok: false,
        error: 'forbidden',
      })
      expect(
        (await page('teacher', reference)).entrySections.find(
          (s) => s.key === 'final_report',
        )?.entries,
      ).toEqual([])
      expect((await share('leader', true)).ok).toBe(true)
      expect(
        (await page('teacher', reference)).entrySections[0]?.entries.length,
      ).toBe(1)
      expect((await share('leader', false)).ok).toBe(true)
      expect(
        (await page('teacher', reference)).entrySections[0]?.entries.length,
      ).toBe(0)
    })
  },
)
