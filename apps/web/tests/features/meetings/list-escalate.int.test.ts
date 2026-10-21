import { randomUUID } from 'node:crypto'
import type { MeetingListFilters } from '@gront-lys/core/cases'
import { osloDay } from '@gront-lys/core/oslo'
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
  reportDeviationAction,
  saveMinutesAndCloseAction,
} from '../../../src/features/cases/actions.ts'
import { changeCasePersonAction } from '../../../src/features/cases/entry-actions.ts'
import {
  createMeetingAction,
  listMeetingsAction,
  meetingOptionsAction,
  type NewMeetingData,
} from '../../../src/features/meetings/actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0020, AC-13 and AC-14 on the app role, under RLS: "Ta opp i møte" on a deviation (its
// prefill, who may, the `created_from` link with `link_added` on both, the restricted audience
// carried over, the link line only for who sees the deviation), and "Møter" in full: "Kommende"
// and "Tidligere" in their date orders, "Hva slags", "Deltaker" and "Status", and "Lest av" from
// one count per page that follows the current minutes version. Every date comes from the app.
describe.skipIf(!testEnv)(
  'escalating a deviation and the full meeting list',
  () => {
    let dbs: TestDbs
    let fx: Fixture
    let school: { id: string; slug: string }
    let classCode: string
    let deviationId: string
    const users: Record<string, string> = {}
    const members: Record<string, string> = {}
    const today = osloDay(new Date())

    function member(name: string): string {
      const value = members[name]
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
        office: 'office',
        reporter: 'teacher',
        anna: 'teacher',
        bo: 'teacher',
      })) {
        users[name] = await fx.user()
        members[name] = await fx.member({
          schoolId: school.id,
          userId: users[name],
          role,
        })
      }
      members.former = await fx.member({
        schoolId: school.id,
        status: 'deactivated',
      })
      const { rows } = await dbs.owner.query(
        'select code from licence_class where deputy_area is null order by sort_order limit 1',
      )
      classCode = (rows[0] as { code: string }).code
    })

    afterAll(async () => {
      await fx?.cleanup()
      await dbs?.end()
    })

    function deps(name: string): SchoolDeps {
      return {
        db: dbs.app.db,
        resolveSession: async () => signedInAs(users[name]),
        logger: { warn: () => {} },
      }
    }

    function create(
      name: string,
      details: Partial<NewMeetingData> = {},
      id = randomUUID(),
    ) {
      return runSchoolAction(deps(name), {
        action: 'case.create',
        data: {
          slug: school.slug,
          id,
          title: 'Avvik tatt opp i møte',
          category: 'escalated_deviation',
          participantMemberIds: [member('anna')],
          dueOn: '2099-03-02',
          startsAt: '09:00',
          durationMinutes: 60,
          classCode: undefined,
          agenda: [],
          ...details,
        },
        handler: createMeetingAction,
      })
    }

    function options(name: string, sourceCaseId?: string) {
      return runSchoolAction(deps(name), {
        action: 'case.create',
        data: { slug: school.slug, sourceCaseId },
        handler: meetingOptionsAction,
      })
    }

    async function page(
      name: string,
      reference: string,
    ): Promise<CasePageData | undefined> {
      const read = await runSchoolAction(deps(name), {
        action: 'case.read',
        data: { slug: school.slug, reference },
        handler: caseByReferenceAction,
      })
      return read.ok ? read.value : undefined
    }

    async function list(
      name: string,
      filters: Partial<MeetingListFilters> = {},
      after?: { dueOn: string; number: number },
    ) {
      const answer = await runSchoolAction(deps(name), {
        action: 'case.list',
        data: { slug: school.slug, tab: 'kommende', ...filters, after },
        handler: listMeetingsAction,
      })
      if (!answer.ok) throw new Error(`${name} cannot list`)
      return answer.value
    }

    const references = (l: Awaited<ReturnType<typeof list>>) =>
      l.rows.map((r) => r.reference)

    async function scalar(query: string, values: unknown[]): Promise<number> {
      const { rows } = await dbs.owner.query(query, values)
      return (rows[0] as { n: number }).n
    }

    const meetingCount = () =>
      scalar(
        `select count(*)::int as n from case_file where school_id = $1 and type = 'meeting'`,
        [school.id],
      )

    describe('"Ta opp i møte" (AC-13)', () => {
      it('offers it to a leader of the deviation only', async () => {
        const reported = await runSchoolAction(deps('reporter'), {
          action: 'case.create',
          data: {
            slug: school.slug,
            id: randomUUID(),
            category: 'near_miss',
            title: 'Nesten kollisjon',
            text: 'Elev E-4821 bremset for sent.',
            classCode,
          },
          handler: reportDeviationAction,
        })
        expect(reported).toEqual({ ok: true, value: { reference: 'AVV-1' } })
        const asLeader = await page('leader', 'AVV-1')
        if (!asLeader) throw new Error('the leader reads the deviation')
        deviationId = asLeader.caseId
        const added = await runSchoolAction(deps('leader'), {
          action: 'case.update',
          data: {
            slug: school.slug,
            caseId: deviationId,
            memberId: member('anna'),
            role: 'affected' as const,
            add: true,
          },
          handler: changeCasePersonAction,
        })
        expect(added.ok).toBe(true)
        // A former member left on the case is no one a meeting can invite.
        await dbs.owner.query(
          `insert into case_person (school_id, case_id, member_id, role)
         values ($1, $2, $3, 'affected')`,
          [school.id, deviationId, member('former')],
        )
        expect(asLeader.canEscalate).toBe(true)
        expect((await page('reporter', 'AVV-1'))?.canEscalate).toBe(false)
        expect((await page('anna', 'AVV-1'))?.canEscalate).toBe(false)
      })

      it('fills in the class and the affected teachers who are still active members', async () => {
        const answer = await options('leader', deviationId)
        if (!answer.ok) throw new Error('refused')
        expect(answer.value.source).toEqual({
          caseId: deviationId,
          type: 'deviation',
          reference: 'AVV-1',
          title: 'Nesten kollisjon',
          classCode,
          participantMemberIds: [member('anna')],
          restricted: false,
        })
        // Without a source the form opens empty.
        const plain = await options('leader')
        expect(plain.ok && plain.value.source).toBeUndefined()
      })

      it('refuses the prefill to who may not escalate it, in the error order', async () => {
        // The reporter creates no meetings at all; office does, but cannot see the deviation.
        expect(await options('reporter', deviationId)).toEqual({
          ok: false,
          error: 'forbidden',
        })
        expect(await options('office', deviationId)).toEqual({
          ok: false,
          error: 'not_found',
        })
        expect(await options('leader', randomUUID())).toEqual({
          ok: false,
          error: 'not_found',
        })
      })

      it('creates the meeting linked to the deviation, with `link_added` on both', async () => {
        const id = randomUUID()
        const made = await create(
          'leader',
          { classCode, sourceCaseId: deviationId },
          id,
        )
        expect(made).toEqual({ ok: true, value: { reference: 'MØT-1' } })
        const { rows } = await dbs.owner.query(
          `select from_case_id, to_case_id, kind, source_event_id from case_link where school_id = $1`,
          [school.id],
        )
        expect(rows).toEqual([
          {
            from_case_id: id,
            to_case_id: deviationId,
            kind: 'created_from',
            source_event_id: null,
          },
        ])
        const meetingPage = await page('leader', 'MØT-1')
        expect(meetingPage?.links).toEqual([
          expect.objectContaining({
            reference: 'AVV-1',
            direction: 'outgoing',
            kind: 'created_from',
            type: 'deviation',
          }),
        ])
        expect(
          meetingPage?.events.find((e) => e.kind === 'link_added')?.link,
        ).toEqual({
          reference: 'AVV-1',
          direction: 'outgoing',
          kind: 'created_from',
          type: 'deviation',
        })
        const deviationPage = await page('leader', 'AVV-1')
        expect(
          deviationPage?.events.find((e) => e.kind === 'link_added')?.link,
        ).toEqual({
          reference: 'MØT-1',
          direction: 'incoming',
          kind: 'created_from',
          type: 'meeting',
        })
        // A replay writes no second meeting and no second link.
        expect(
          await create('leader', { classCode, sourceCaseId: deviationId }, id),
        ).toEqual({ ok: true, value: { reference: 'MØT-1' } })
        expect(
          await scalar(
            'select count(*)::int as n from case_link where school_id = $1',
            [school.id],
          ),
        ).toBe(1)
      })

      it('shows the meeting to a participant who is not on the deviation, without the link', async () => {
        const made = await create('leader', {
          classCode,
          sourceCaseId: deviationId,
          participantMemberIds: [member('anna'), member('bo')],
        })
        expect(made).toEqual({ ok: true, value: { reference: 'MØT-2' } })
        const asBo = await page('bo', 'MØT-2')
        if (!asBo) throw new Error('bo takes part, so sees the meeting')
        expect(asBo.links).toEqual([])
        expect(asBo.events.some((e) => e.kind === 'link_added')).toBe(false)
        expect(await page('bo', 'AVV-1')).toBeUndefined()
        // Anna is on the deviation as affected, so sees both and the link.
        expect((await page('anna', 'MØT-2'))?.links).toHaveLength(1)
      })

      it('refuses the create to who may not escalate, taking no number', async () => {
        const before = await meetingCount()
        // Office cannot see the deviation; Anna sees it, as affected, but leads nothing.
        expect(
          await create('office', {
            category: 'other',
            sourceCaseId: deviationId,
          }),
        ).toEqual({ ok: false, error: 'not_found' })
        expect(
          await create('anna', {
            participantMemberIds: [member('bo')],
            sourceCaseId: deviationId,
          }),
        ).toEqual({ ok: false, error: 'forbidden' })
        expect(await create('leader', { sourceCaseId: randomUUID() })).toEqual({
          ok: false,
          error: 'not_found',
        })
        expect(await meetingCount()).toBe(before)
      })

      it('makes a meeting from a restricted deviation restricted, whatever the browser sends', async () => {
        await dbs.owner.query(
          `update case_file set audience = 'restricted' where id = $1`,
          [deviationId],
        )
        const answer = await options('leader', deviationId)
        expect(answer.ok && answer.value.source?.restricted).toBe(true)
        // A deputy never leads a restricted case, so may not escalate it.
        expect(await options('deputy', deviationId)).toEqual({
          ok: false,
          error: 'not_found',
        })
        const id = randomUUID()
        expect(
          await create('leader', { classCode, sourceCaseId: deviationId }, id),
        ).toEqual({ ok: true, value: { reference: 'MØT-3' } })
        expect(
          (
            await dbs.owner.query(
              'select audience from case_file where id = $1',
              [id],
            )
          ).rows,
        ).toEqual([{ audience: 'restricted' }])
        // The participant still sees the meeting they are on.
        expect(await page('anna', 'MØT-3')).toBeDefined()
        // A plain meeting stays standard.
        const plainId = randomUUID()
        await create('leader', { category: 'guidance' }, plainId)
        expect(
          (
            await dbs.owner.query(
              'select audience from case_file where id = $1',
              [plainId],
            )
          ).rows,
        ).toEqual([{ audience: 'standard' }])
      })
    })

    describe('"Møter" in full (AC-14)', () => {
      let heldId: ReturnType<typeof randomUUID>
      let heldRef: string
      let cancelledRef: string
      let officeRef: string

      async function minutes(summary: string, close: boolean) {
        const p = await page('leader', heldRef)
        if (!p) throw new Error('the leader reads the meeting')
        const saved = await runSchoolAction(deps('leader'), {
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
        if (!saved.ok) throw new Error(`minutes refused: ${saved.error}`)
        return (await page('leader', heldRef))?.minutes?.version ?? 0
      }

      beforeAll(async () => {
        // Held today with Anna and Bo, its minutes saved and closed; Anna confirms.
        heldId = randomUUID()
        const held = await create(
          'leader',
          {
            category: 'guidance',
            title: 'Veiledning i dag',
            dueOn: today,
            participantMemberIds: [member('anna'), member('bo')],
          },
          heldId,
        )
        if (!held.ok) throw new Error('held')
        heldRef = held.value.reference
        const version = await minutes('Vi gikk gjennom kjøringen.', true)
        const confirmed = await runSchoolAction(deps('anna'), {
          action: 'case.read',
          data: {
            slug: school.slug,
            caseId: heldId,
            receiptId: randomUUID(),
            sectionVersion: version,
          },
          handler: confirmMinutesAction,
        })
        if (!confirmed.ok) throw new Error('anna confirms')
        // Cancelled long ago, with Bo only.
        const cancelledId = randomUUID()
        const cancelled = await create(
          'leader',
          {
            category: 'clarification',
            title: 'Avklaring avlyst',
            dueOn: '2020-01-10',
            participantMemberIds: [member('bo')],
          },
          cancelledId,
        )
        if (!cancelled.ok) throw new Error('cancelled')
        cancelledRef = cancelled.value.reference
        const p = await page('leader', cancelledRef)
        const moved = await runSchoolAction(deps('leader'), {
          action: 'case.update',
          data: {
            slug: school.slug,
            caseId: cancelledId,
            seenEventId: p?.seenEventId,
            expectedVersion: p?.version ?? 0,
            to: 'cancel',
            reason: 'Læreren var syk.',
          },
          handler: moveCaseAction,
        })
        if (!moved.ok) throw new Error(`cancel refused: ${moved.error}`)
        // A staff meeting office organises, with Bo.
        const office = await create('office', {
          category: 'all_staff',
          title: 'Personalmøte',
          dueOn: '2099-01-15',
          participantMemberIds: [member('bo')],
        })
        if (!office.ok) throw new Error('office')
        officeRef = office.value.reference
      })

      it('lists "Kommende" earliest first and "Tidligere" latest first, each with its own steps', async () => {
        const upcoming = await list('leader')
        expect(upcoming.filters.tab).toBe('kommende')
        expect(upcoming.steps).toEqual(['planned', 'held'])
        expect(references(upcoming)).toEqual([
          officeRef,
          'MØT-1',
          'MØT-2',
          'MØT-3',
          'MØT-4',
        ])
        expect(upcoming.rows.every((r) => r.readBy === undefined)).toBe(true)
        const past = await list('leader', { tab: 'tidligere' })
        expect(past.steps).toEqual(['closed', 'cancelled'])
        expect(references(past)).toEqual([heldRef, cancelledRef])
      })

      it('counts "Lest av" on the closed meeting only: Anna of Anna and Bo', async () => {
        const past = await list('leader', { tab: 'tidligere' })
        const row = (ref: string) => past.rows.find((r) => r.reference === ref)
        expect(row(heldRef)?.readBy).toEqual({ read: 1, participants: 2 })
        expect(row(cancelledRef)?.readBy).toBeUndefined()
        // Anna sees the same count on her own meeting.
        const asAnna = await list('anna', { tab: 'tidligere' })
        expect(references(asAnna)).toEqual([heldRef])
        expect(asAnna.rows[0]?.readBy).toEqual({ read: 1, participants: 2 })
      })

      it('counts a receipt of an older minutes version as not read', async () => {
        const p = await page('leader', heldRef)
        const reopened = await runSchoolAction(deps('leader'), {
          action: 'case.update',
          data: {
            slug: school.slug,
            caseId: heldId,
            seenEventId: p?.seenEventId,
            expectedVersion: p?.version ?? 0,
            to: 'reopen',
            reason: 'Rettet en skrivefeil.',
          },
          handler: moveCaseAction,
        })
        if (!reopened.ok) throw new Error(`reopen refused: ${reopened.error}`)
        await minutes('Vi gikk gjennom kjøringen og speilene.', true)
        const past = await list('leader', { tab: 'tidligere' })
        expect(past.rows.find((r) => r.reference === heldRef)?.readBy).toEqual({
          read: 0,
          participants: 2,
        })
      })

      it('filters by status within the tab, dropping a status of the other tab', async () => {
        expect(
          references(
            await list('leader', { tab: 'tidligere', status: 'cancelled' }),
          ),
        ).toEqual([cancelledRef])
        const crossed = await list('leader', {
          tab: 'tidligere',
          status: 'planned',
        })
        expect(crossed.filters.status).toBeUndefined()
        expect(references(crossed)).toEqual([heldRef, cancelledRef])
        expect(references(await list('leader', { status: 'held' }))).toEqual([])
      })

      it('filters by "Hva slags"', async () => {
        expect(
          references(await list('leader', { category: 'all_staff' })),
        ).toEqual([officeRef])
        expect(
          references(
            await list('leader', { tab: 'tidligere', category: 'guidance' }),
          ),
        ).toEqual([heldRef])
      })

      it('filters by "Deltaker": a participant, the organiser, or "Meg"', async () => {
        const leader = await list('leader')
        expect(leader.members?.map((o) => o.id)).toContain(member('bo'))
        expect(
          references(await list('leader', { participant: member('bo') })),
        ).toEqual([officeRef, 'MØT-2'])
        // The organiser takes part in the meeting they own.
        expect(
          references(await list('leader', { participant: member('office') })),
        ).toEqual([officeRef])
        expect(
          references(
            await list('bo', { tab: 'tidligere', participant: 'meg' }),
          ),
        ).toEqual([heldRef, cancelledRef])
        expect(
          references(await list('office', { participant: 'meg' })),
        ).toEqual([officeRef])
      })

      it("offers the roster only to those who create meetings; a teacher's member id reads as everyone", async () => {
        const asBo = await list('bo', { participant: member('anna') })
        expect(asBo.members).toBeUndefined()
        expect(asBo.filters.participant).toBeUndefined()
        // Bo sees only the meetings Bo is on: RLS, whatever the filter.
        expect(references(asBo)).toEqual([officeRef, 'MØT-2'])
      })

      it('pages "Tidligere" on the date and the number without a skip', async () => {
        const answer = await runSchoolAction(deps('leader'), {
          action: 'case.list',
          data: { slug: school.slug, tab: 'tidligere' },
          handler: listMeetingsAction,
        })
        if (!answer.ok) throw new Error('refused')
        expect(answer.value.next).toBeUndefined()
        const held = answer.value.rows[0]
        if (!held?.dueOn) throw new Error('a dated row')
        const rest = await list(
          'leader',
          { tab: 'tidligere' },
          { dueOn: held.dueOn, number: Number(held.reference.split('-')[1]) },
        )
        expect(references(rest)).toEqual([cancelledRef])
      })
    })
  },
)
