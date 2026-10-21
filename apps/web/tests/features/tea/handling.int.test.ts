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
  saveDeviationSectionAction,
  updateCaseFieldsAction,
} from '../../../src/features/cases/actions.ts'
import {
  addCaseEntryAction,
  shareCaseEntryAction,
} from '../../../src/features/cases/entry-actions.ts'
import {
  createTeaDeviationAction,
  type TeaReportData,
} from '../../../src/features/tea/actions.ts'
import type { TeaSectionKey } from '../../../src/features/tea/tea-sections.tsx'
import { signedInAs } from '../../support/signed-in'

// Spec 0021, build plan task 2 (AC-6, AC-7, AC-9, with AC-13's hidden reasons) on the app role,
// under RLS: a TEA deviation worked one step at a time by a deputy lead for the class's area, the
// check in TEA, the close and the final report by the faglig leder only, a send back and a reopen
// that need each step saved again, the late flags computed by the server, and what the reporter
// reads at the end. Dates come from the test's own clock in Europe/Oslo, as the server's do; the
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
        handler: saveDeviationSectionAction,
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

    const forward = [
      ['triage', triage, 'investigating'],
      ['investigation', investigation, 'correcting'],
      ['correction', correction, 'notifying'],
      ['notification', notification, 'verifying'],
    ] as const

    // Works a new case through to `verifying` as `name`, each step's section saved before its move.
    async function toVerifying(name: string, reference: string) {
      for (const [key, content, to] of forward) {
        expect((await save(name, reference, key, content)).ok).toBe(true)
        expect((await move(name, reference, to)).ok).toBe(true)
      }
    }

    it('lets a deputy work every step before the check, and only the faglig leder verify, close and write the final report (AC-7, AC-9)', async () => {
      const reference = await reported()
      let deputy = await page('deputy', reference)
      expect(deputy.offered.moves).toEqual([
        expect.objectContaining({
          to: 'investigating',
          missingSection: 'triage',
        }),
      ])
      expect(deputy.dueOn).toBe(addDays(trainingOn, 4))

      // Leaving `correcting` needs the correction (AC-7).
      for (const [key, content, to] of forward.slice(0, 2)) {
        expect((await save('deputy', reference, key, content)).ok).toBe(true)
        expect((await move('deputy', reference, to)).ok).toBe(true)
      }
      expect(await move('deputy', reference, 'notifying')).toEqual({
        ok: false,
        error: 'section_required',
      })
      // The timing a client sends is dropped and computed again (AC-6).
      expect(
        (
          await save('deputy', reference, 'correction', {
            ...correction,
            correctionTiming: 'late',
          })
        ).ok,
      ).toBe(true)
      deputy = await page('deputy', reference)
      expect(deputy.teaCorrection?.content?.correctionTiming).toBe('on_time')
      // The correction ends the four day due date (AC-5).
      expect(deputy.dueOn).toBe(undefined)
      expect((await move('deputy', reference, 'notifying')).ok).toBe(true)
      expect(
        (await save('deputy', reference, 'notification', notification)).ok,
      ).toBe(true)
      expect((await move('deputy', reference, 'verifying')).ok).toBe(true)

      // At `verifying` only the faglig leder moves, cancels, checks and writes the final report.
      deputy = await page('deputy', reference)
      expect(deputy.offered.moves).toEqual([])
      expect(deputy.offered.case).not.toContain('cancel')
      expect(deputy.teaVerification?.canSave).toBe(false)
      expect(deputy.teaNotification?.canSave).toBe(true)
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
      expect(await move('leader', reference, 'correcting')).toEqual({
        ok: false,
        error: 'reason_required',
      })
      const sendBack = 'Timen står fortsatt på feil trinn.'
      expect((await move('leader', reference, 'correcting', sendBack)).ok).toBe(
        true,
      )

      // After the send back the old correction does not carry the move; saving it again does, even
      // unchanged, and the same goes for the notification at `notifying`.
      deputy = await page('deputy', reference)
      expect(deputy.offered.moves).toEqual([
        expect.objectContaining({
          to: 'notifying',
          missingSection: 'correction',
        }),
      ])
      expect(await move('deputy', reference, 'notifying')).toEqual({
        ok: false,
        error: 'section_required',
      })
      const resaved = await save('deputy', reference, 'correction', correction)
      // The spoofed save above was the first, version 1; this re-save of the same content after the
      // send back writes version 2.
      expect(resaved.ok && resaved.value.sectionVersion).toBe(2)
      expect((await move('deputy', reference, 'notifying')).ok).toBe(true)
      expect(await move('deputy', reference, 'verifying')).toEqual({
        ok: false,
        error: 'section_required',
      })
      expect(
        (await save('deputy', reference, 'notification', notification)).ok,
      ).toBe(true)
      expect((await move('deputy', reference, 'verifying')).ok).toBe(true)

      // The old "still wrong" check does not close it; a new one does.
      expect(await move('leader', reference, 'closed')).toEqual({
        ok: false,
        error: 'section_required',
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
        (e) => e.kind === 'step_changed' && e.to === 'correcting',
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

    it('reopens by where the case stopped, and only the faglig leder reopens from the check (AC-1, AC-7)', async () => {
      // Cancelled at triage, even with a triage that found a TEA error: back to `reported`, where
      // the triage must be saved again.
      const atTriage = await reported()
      expect((await save('deputy', atTriage, 'triage', triage)).ok).toBe(true)
      expect(
        (await move('deputy', atTriage, 'cancel', 'Meldt dobbelt.')).ok,
      ).toBe(true)
      expect((await move('deputy', atTriage, 'reopen', 'Var riktig.')).ok).toBe(
        true,
      )
      const reopened = await page('deputy', atTriage)
      expect(reopened.step).toBe('reported')
      expect(reopened.offered.moves[0]?.missingSection).toBe('triage')

      // Cancelled while investigating, with nothing investigated: back to `investigating`.
      const early = await reported()
      expect((await save('deputy', early, 'triage', triage)).ok).toBe(true)
      expect((await move('deputy', early, 'investigating')).ok).toBe(true)
      expect((await move('deputy', early, 'cancel', 'Feil skole.')).ok).toBe(
        true,
      )
      expect((await move('deputy', early, 'reopen', 'Riktig skole.')).ok).toBe(
        true,
      )
      expect((await page('deputy', early)).step).toBe('investigating')

      // Closed from `verifying`: only the faglig leder reopens, to `correcting`, and the old
      // correction no longer carries the case on.
      const done = await reported()
      await toVerifying('deputy', done)
      expect(
        (await save('leader', done, 'verification', verification('correct')))
          .ok,
      ).toBe(true)
      expect((await move('leader', done, 'closed')).ok).toBe(true)
      expect((await page('deputy', done)).offered.case).not.toContain('reopen')
      expect(await move('deputy', done, 'reopen', 'Ny feil i TEA.')).toEqual({
        ok: false,
        error: 'forbidden',
      })
      expect((await move('leader', done, 'reopen', 'Ny feil i TEA.')).ok).toBe(
        true,
      )
      const again = await page('deputy', done)
      expect(again.step).toBe('correcting')
      expect(again.offered.moves[0]?.missingSection).toBe('correction')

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

    it('refuses the investigation for a triage that found no TEA error (AC-7)', async () => {
      const reference = await reported()
      expect(
        (
          await save('deputy', reference, 'triage', {
            isTeaError: false,
            text: 'Gjelder ikke TSK.',
          })
        ).ok,
      ).toBe(true)
      expect(await move('deputy', reference, 'investigating')).toEqual({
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
