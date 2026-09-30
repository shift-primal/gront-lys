import { randomUUID } from 'node:crypto'
import {
  type CaseContext,
  cancel,
  changeStep,
  createCase,
  reopen,
} from '@gront-lys/core/cases'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createCaseRecord, loadCase, updateCase } from '../src/cases.ts'
import { caseEvent, caseFile } from '../src/schema/index.ts'
import { withSchool } from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  sqlState,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

describe.skipIf(!testEnv)('case spine on the app role', () => {
  let dbs: TestDbs
  let fx: Fixture
  let a: { id: string; slug: string }
  let b: { id: string; slug: string }
  let leaderUser: string
  let leader: string
  let teacherUser: string
  let teacher: string
  let otherUser: string

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    a = await fx.school()
    b = await fx.school()
    leaderUser = await fx.user()
    leader = await fx.member({
      schoolId: a.id,
      userId: leaderUser,
      role: 'faglig_leder',
    })
    teacherUser = await fx.user()
    teacher = await fx.member({ schoolId: a.id, userId: teacherUser })
    otherUser = await fx.user()
    await fx.member({ schoolId: b.id, userId: otherUser, role: 'faglig_leder' })
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function ctx(memberId: string): CaseContext {
    return { now: new Date(), actor: { kind: 'member', memberId } }
  }

  function inSchool<T>(
    userId: string,
    slug: string,
    fn: Parameters<typeof withSchool<T>>[2],
  ) {
    return withSchool(dbs.app.db, { userId, slug }, fn)
  }

  function report(userId: string, slug: string, title: string) {
    const id = randomUUID()
    return inSchool(userId, slug, (tx, scope) =>
      createCaseRecord(tx, {
        id,
        type: 'deviation',
        build: () =>
          createCase(
            {
              id,
              type: 'deviation',
              title,
              reporterMemberId: scope.memberId,
              activeLeaderId:
                scope.role === 'faglig_leder' ? scope.memberId : leader,
            },
            ctx(scope.memberId),
          ),
      }),
    )
  }

  it('creates AVV-1, moves it to handling, and keeps every step on the timeline (AC-2, AC-3, AC-15)', async () => {
    const created = await report(teacherUser, a.slug, 'Glemte speilkontroll')
    expect(created).toMatchObject({ ok: true, value: { ok: true } })
    if (!created.ok || !created.value.ok) throw new Error('create failed')
    const { caseId, number } = created.value.value
    expect(number).toBe(1)

    const moved = await inSchool(teacherUser, a.slug, (tx, scope) =>
      updateCase(tx, {
        caseId,
        act: (state) =>
          changeStep(
            state,
            { to: 'handling', expectedVersion: state.case.version },
            ctx(scope.memberId),
          ),
      }),
    )
    expect(moved).toMatchObject({
      ok: true,
      value: {
        ok: true,
        value: { case: { step: 'handling', stage: 'in_progress', version: 2 } },
      },
    })

    const { rows } = await dbs.owner.query(
      'select kind, actor_member_id, body from case_event where case_id = $1 order by created_at, id',
      [caseId],
    )
    expect(rows).toEqual([
      {
        kind: 'created',
        actor_member_id: teacher,
        body: {
          title: 'Glemte speilkontroll',
          step: 'reported',
          ownerMemberId: leader,
        },
      },
      {
        kind: 'step_changed',
        actor_member_id: teacher,
        body: { from: 'reported', to: 'handling' },
      },
    ])

    const loaded = await inSchool(teacherUser, a.slug, (tx) =>
      loadCase(tx, { caseId }),
    )
    expect(loaded).toMatchObject({
      ok: true,
      value: {
        ok: true,
        value: {
          case: { ownerMemberId: leader, number: 1, closedAt: undefined },
          people: [{ memberId: teacher, role: 'reporter' }],
        },
      },
    })
  })

  it('numbers per school and type, so school B also starts at AVV-1 (AC-2)', async () => {
    const second = await report(leaderUser, a.slug, 'Nummer to')
    const inB = await report(otherUser, b.slug, 'Første i B')
    expect(second).toMatchObject({ value: { value: { number: 2 } } })
    expect(inB).toMatchObject({ value: { value: { number: 1 } } })
  })

  it('hides every case row of school A inside school B (AC-12)', async () => {
    const seen = await inSchool(otherUser, b.slug, async (tx) => {
      const cases = await tx
        .select({ school: caseFile.schoolId })
        .from(caseFile)
      const events = await tx
        .select({ school: caseEvent.schoolId })
        .from(caseEvent)
      return [...cases, ...events].filter((r) => r.school === a.id)
    })
    expect(seen).toEqual({ ok: true, value: [] })
  })

  it('refuses any UPDATE of an event, on the app role and the owner, and DELETE on the app role (AC-7)', async () => {
    const [event] = (
      await dbs.owner.query<{ id: string }>(
        'select id from case_event where school_id = $1 limit 1',
        [a.id],
      )
    ).rows
    if (!event) throw new Error('no event')

    const asApp = (query: ReturnType<typeof sql>) =>
      sqlState(inSchool(leaderUser, a.slug, (tx) => tx.execute(query)))
    expect(
      await asApp(
        sql`update case_event set body = '{}' where id = ${event.id}`,
      ),
    ).toBe('42501')
    expect(
      await asApp(sql`delete from case_event where id = ${event.id}`),
    ).toBe('42501')

    const owner = await sqlState(
      dbs.owner.query("update case_event set body = '{}' where id = $1", [
        event.id,
      ]),
    )
    expect(owner).toBe('23514')
  })

  it('rejects a (type, step, stage) the registry does not list and a closed_at out of step (AC-4)', async () => {
    const insert = (step: string, stage: string, closedAt: string | null) =>
      sqlState(
        dbs.owner.query(
          `insert into case_file (school_id, type, number, title, stage, step, owner_member_id, closed_at)
           values ($1, 'deviation', 999, 'x', $2, $3, $4, $5)`,
          [a.id, stage, step, leader, closedAt],
        ),
      )
    expect(await insert('handling', 'new', null)).toBe('23514')
    expect(await insert('closed', 'closed', null)).toBe('23514')
  })

  it('refuses a system event with a member id and a member event without one (AC-16)', async () => {
    const [row] = (
      await dbs.owner.query<{ id: string }>(
        'select id from case_file where school_id = $1 limit 1',
        [a.id],
      )
    ).rows
    const insert = (actorKind: string, actorMemberId: string | null) =>
      sqlState(
        dbs.owner.query(
          `insert into case_event (school_id, case_id, kind, actor_kind, actor_member_id, body)
           values ($1, $2, 'note_added', $3, $4, '{"text":"x"}')`,
          [a.id, row?.id, actorKind, actorMemberId],
        ),
      )
    expect(await insert('system', leader)).toBe('23514')
    expect(await insert('member', null)).toBe('23514')
  })

  it('closes, reopens with a reason and cancels, with closed_at in step each time (AC-5, AC-6)', async () => {
    const created = await report(leaderUser, a.slug, 'Syklus')
    if (!created.ok || !created.value.ok) throw new Error('create failed')
    const { caseId } = created.value.value
    const act = (fn: Parameters<typeof updateCase>[1]['act']) =>
      inSchool(leaderUser, a.slug, (tx) => updateCase(tx, { caseId, act: fn }))

    const closed = await act((s) =>
      changeStep(
        s,
        { to: 'closed', expectedVersion: s.case.version },
        ctx(leader),
      ),
    )
    expect(closed).toMatchObject({
      value: {
        value: { case: { stage: 'closed', closedAt: expect.any(Date) } },
      },
    })
    const frozen = await act((s) =>
      cancel(s, { expectedVersion: s.case.version, reason: 'x' }, ctx(leader)),
    )
    expect(frozen).toEqual({
      ok: true,
      value: { ok: false, error: 'case_frozen' },
    })

    const reopened = await act((s) =>
      reopen(
        s,
        { expectedVersion: s.case.version, reason: 'Ny info' },
        ctx(leader),
      ),
    )
    expect(reopened).toMatchObject({
      value: { value: { case: { step: 'handling', closedAt: undefined } } },
    })
    const cancelled = await act((s) =>
      cancel(
        s,
        { expectedVersion: s.case.version, reason: 'Duplikat' },
        ctx(leader),
      ),
    )
    expect(cancelled).toMatchObject({
      value: {
        value: { case: { stage: 'cancelled', closedAt: expect.any(Date) } },
      },
    })

    const { rows } = await dbs.owner.query(
      'select kind, reason from case_event where case_id = $1 order by created_at, id',
      [caseId],
    )
    expect(rows).toEqual([
      { kind: 'created', reason: null },
      { kind: 'closed', reason: null },
      { kind: 'reopened', reason: 'Ny info' },
      { kind: 'cancelled', reason: 'Duplikat' },
    ])
  })

  it('rejects a cancelled, reopened or due_changed event without a reason (AC-5)', async () => {
    const [row] = (
      await dbs.owner.query<{ id: string }>(
        'select id from case_file where school_id = $1 limit 1',
        [a.id],
      )
    ).rows
    for (const kind of ['cancelled', 'reopened', 'due_changed']) {
      const state = await sqlState(
        dbs.owner.query(
          `insert into case_event (school_id, case_id, kind, actor_kind, actor_member_id, body)
           values ($1, $2, $3, 'member', $4, '{"from":"a","to":"b"}')`,
          [a.id, row?.id, kind, leader],
        ),
      )
      expect(state).toBe('23514')
    }
  })
})
