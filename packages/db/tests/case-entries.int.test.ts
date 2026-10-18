import { randomUUID } from 'node:crypto'
import {
  addMeetingDecision,
  followUpCreate,
  meetingCreate,
} from '@gront-lys/core/cases'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  linkedDecisionIds,
  loadSectionEntries,
  loadStepFacts,
} from '../src/case-entries.ts'
import { listCaseLinks } from '../src/case-links.ts'
import { createCaseRecord, loadCase, updateCase } from '../src/cases.ts'
import { accessActor, withSchool } from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

// Spec 0020, AC-8 to AC-10: `loadSectionEntries` (one section's entries, corrections included,
// oldest first in the order they were written), `linkedDecisionIds` through `app_decision_linked` (a
// viewer who cannot see the follow up still gets its decision, an outsider nothing), and a
// follow up's link written with its `source_event_id` and listed with it.
describe.skipIf(!testEnv)('meeting decisions on the app role', () => {
  let dbs: TestDbs
  let fx: Fixture
  let a: { id: string; slug: string }
  const users: Record<string, string> = {}
  const members: Record<string, string> = {}
  const meetingId = randomUUID()
  const first = randomUUID()
  const second = randomUUID()
  const correction = randomUUID()
  const followUpId = randomUUID()

  function id(record: Record<string, string>, name: string): string {
    const value = record[name]
    if (!value) throw new Error(`no ${name}`)
    return value
  }

  function as<T>(name: string, fn: Parameters<typeof withSchool<T>>[2]) {
    return withSchool(dbs.app.db, { userId: id(users, name), slug: a.slug }, fn)
  }

  // The context's time for each write; `case_event.created_at` is the insert's own moment, so
  // the timeline order is the write order whatever `now` says.
  const at = (minute: number) =>
    new Date(`2026-10-17T10:${String(minute).padStart(2, '0')}:00Z`)

  function decide(
    entryId: string,
    minute: number,
    content: Record<string, unknown>,
    correctsEventId?: string,
  ) {
    return as('leader', (tx, scope) =>
      updateCase(tx, {
        caseId: meetingId,
        actor: accessActor(scope),
        action: { key: 'addEntry', section: 'decisions' },
        act: async (state) =>
          addMeetingDecision(
            state,
            {
              id: entryId,
              content,
              correctsEventId,
              corrected: correctsEventId
                ? {
                    caseId: meetingId,
                    kind: 'entry_added',
                    sectionKey: 'decisions',
                    redaction: undefined,
                  }
                : undefined,
              byLeader: true,
              // A leader's correction reads no chain.
              entries: [],
            },
            {
              now: at(minute),
              actor: { kind: 'member', memberId: scope.memberId },
            },
          ),
      }),
    )
  }

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    a = await fx.school()
    for (const [name, role] of [
      ['leader', 'faglig_leder'],
      ['office', 'office'],
      ['teacher', 'teacher'],
      ['outsider', 'teacher'],
    ] as const) {
      users[name] = await fx.user()
      members[name] = await fx.member({
        schoolId: a.id,
        userId: users[name],
        role,
      })
    }
    // An office organiser's staff meeting with the teacher.
    const created = await as('office', (tx, scope) =>
      createCaseRecord(tx, {
        id: meetingId,
        actor: accessActor(scope),
        type: 'meeting',
        build: () =>
          meetingCreate(
            {
              id: meetingId,
              title: 'Personalmøte',
              organiserMemberId: scope.memberId,
              organiser: { role: 'office', deputyAreas: [] },
              category: 'all_staff',
              dueOn: '2026-10-17',
              plan: { startsAt: '09:00', durationMinutes: 60 },
              participantMemberIds: [id(members, 'teacher')],
              participants: {
                [id(members, 'teacher')]: { status: 'active', role: 'teacher' },
              },
            },
            { now: at(0), actor: { kind: 'member', memberId: scope.memberId } },
          ),
      }),
    )
    if (!created.ok || !created.value.ok) throw new Error('create failed')
    for (const write of [
      () => decide(second, 2, { text: 'Andre', needsFollowUp: false }),
      () => decide(first, 1, { text: 'Første', needsFollowUp: true }),
      () =>
        decide(
          correction,
          3,
          { text: 'Første, rettet', needsFollowUp: true },
          first,
        ),
    ]) {
      const done = await write()
      if (!done.ok || !done.value.ok) throw new Error('decision failed')
    }
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  it("loads the section's entries with their corrections, oldest first (AC-8)", async () => {
    const r = await as('teacher', (tx) =>
      loadSectionEntries(tx, meetingId, 'decisions'),
    )
    if (!r.ok) throw new Error(r.error)
    expect(r.value.map((e) => [e.id, e.correctsEventId])).toEqual([
      [second, undefined],
      [first, undefined],
      [correction, first],
    ])
    const none = await as('teacher', (tx) =>
      loadSectionEntries(tx, meetingId, 'minutes'),
    )
    expect(none.ok && none.value).toEqual([])
    // An outsider reads nothing of a meeting they are not on.
    const outsider = await as('outsider', (tx) =>
      loadSectionEntries(tx, meetingId, 'decisions'),
    )
    expect(outsider.ok && outsider.value).toEqual([])
  })

  it("writes the follow up's link with its decision, and every viewer of the meeting reads it as linked (AC-9)", async () => {
    const made = await as('leader', (tx, scope) =>
      createCaseRecord(tx, {
        id: followUpId,
        actor: accessActor(scope),
        type: 'follow_up',
        source: { caseId: meetingId },
        build: async (source) => {
          const facts = source ? await loadStepFacts(tx, source) : undefined
          return followUpCreate(
            {
              id: followUpId,
              title: 'Følg opp',
              reporterMemberId: scope.memberId,
              ownerMemberId: scope.memberId,
              owner: { status: 'active' },
              dueOn: '2026-11-01',
              sourceCaseId: meetingId,
              sourceEventId: correction,
              sourceDecisions: facts,
            },
            { now: at(5), actor: { kind: 'member', memberId: scope.memberId } },
          )
        },
      }),
    )
    if (!made.ok || !made.value.ok) throw new Error('follow up failed')
    const { rows } = await dbs.owner.query(
      `select case_id, body from case_event where kind = 'link_added' and case_id = any($1)
       order by case_id`,
      [[meetingId, followUpId]],
    )
    expect(rows.map((r) => r.body.sourceEventId)).toEqual([first, first])
    const links = await as('leader', (tx) =>
      listCaseLinks(tx, { caseId: meetingId }),
    )
    expect(links.ok && links.value).toMatchObject([
      { caseId: followUpId, direction: 'incoming', sourceEventId: first },
    ])
    // The office organiser cannot see the follow up, yet reads its decision as linked.
    for (const name of ['office', 'leader']) {
      const linked = await as(name, (tx) => linkedDecisionIds(tx, meetingId))
      expect(linked.ok && linked.value).toEqual([first])
    }
    const officeLinks = await as('office', (tx) =>
      listCaseLinks(tx, { caseId: meetingId }),
    )
    expect(officeLinks.ok && officeLinks.value).toEqual([])
    const outsider = await as('outsider', (tx) =>
      linkedDecisionIds(tx, meetingId),
    )
    expect(outsider.ok && outsider.value).toEqual([])
  })

  it('loads the step facts only for a type with a stepCheck (AC-10)', async () => {
    const r = await as('leader', async (tx) => {
      const meeting = await loadCase(tx, { caseId: meetingId })
      const followUp = await loadCase(tx, { caseId: followUpId })
      if (!meeting.ok || !followUp.ok) throw new Error('not loaded')
      return {
        meeting: await loadStepFacts(tx, meeting.value),
        followUp: await loadStepFacts(tx, followUp.value),
      }
    })
    if (!r.ok) throw new Error(r.error)
    expect(r.value.followUp).toBeUndefined()
    expect(r.value.meeting?.links).toEqual([first])
    expect(r.value.meeting?.entries.map((e) => e.id)).toEqual([
      second,
      first,
      correction,
    ])
  })
})
