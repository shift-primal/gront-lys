import { randomUUID } from 'node:crypto'
import { followUpCreate } from '@gront-lys/core/cases'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createCaseRecord, loadCase } from '../src/cases.ts'
import { listInboxCases } from '../src/inbox.ts'
import { accessActor, withSchool } from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

// Spec 0019, AC-1, AC-2 and AC-5: a follow up created on the app role, its default owner,
// who sees it, and the inbox rule that a leader is not handed a new one owned by someone else.
describe.skipIf(!testEnv)('follow ups on the app role', () => {
  let dbs: TestDbs
  let fx: Fixture
  let a: { id: string; slug: string }
  const users: Record<string, string> = {}
  const members: Record<string, string> = {}

  function id(record: Record<string, string>, name: string): string {
    const value = record[name]
    if (!value) throw new Error(`no ${name}`)
    return value
  }

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    a = await fx.school()
    for (const [name, role] of [
      ['leader', 'faglig_leder'],
      ['deputy', 'deputy_lead'],
      ['teacher', 'teacher'],
      ['controller', 'teacher'],
      ['outsider', 'teacher'],
    ] as const) {
      users[name] = await fx.user()
      members[name] = await fx.member({
        schoolId: a.id,
        userId: users[name],
        role,
      })
    }
    await dbs.owner.query(
      `insert into deputy_area_assignment (school_id, area, member_id, assigned_on)
       values ($1, 'mc', $2, '2026-01-01')`,
      [a.id, members.deputy],
    )
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function create(
    creator: string,
    input: { owner: string; dueOn?: string; classCode?: string },
  ) {
    const caseId = randomUUID()
    return withSchool(
      dbs.app.db,
      { userId: id(users, creator), slug: a.slug },
      (tx, scope) =>
        createCaseRecord(tx, {
          id: caseId,
          actor: accessActor(scope),
          type: 'follow_up',
          build: () =>
            followUpCreate(
              {
                id: caseId,
                title: 'Gå gjennom speilrutinen',
                reporterMemberId: scope.memberId,
                ownerMemberId: id(members, input.owner),
                owner: { status: 'active' },
                dueOn: input.dueOn ?? '2099-01-01',
                classCode: input.classCode,
              },
              {
                now: new Date(),
                actor: { kind: 'member', memberId: scope.memberId },
              },
            ),
        }),
    )
  }

  function sees(name: string, caseId: string) {
    return withSchool(
      dbs.app.db,
      { userId: id(users, name), slug: a.slug },
      async (tx) => (await loadCase(tx, { caseId })).ok,
    )
  }

  it('creates TIL-1 owned by a teacher the leader picks, with its due date (AC-1, AC-2)', async () => {
    const created = await create('leader', { owner: 'teacher' })
    if (!created.ok || !created.value.ok) throw new Error('create failed')
    expect(created.value.value.number).toBe(1)
    const { rows } = await dbs.owner.query(
      `select type, step, stage, owner_member_id, due_on::text as due_on
       from case_file where id = $1`,
      [created.value.value.caseId],
    )
    expect(rows).toEqual([
      {
        type: 'follow_up',
        step: 'open',
        stage: 'new',
        owner_member_id: id(members, 'teacher'),
        due_on: '2099-01-01',
      },
    ])
  })

  it('lets a deputy create one with no class when they own it, the creator being the default (AC-2)', async () => {
    const own = await create('deputy', { owner: 'deputy' })
    expect(own).toMatchObject({ ok: true, value: { ok: true } })
    // Someone else as owner is a leader's choice, so only inside the deputy's area.
    expect(await create('deputy', { owner: 'teacher' })).toEqual({
      ok: true,
      value: { ok: false, error: 'forbidden' },
    })
    expect(
      await create('deputy', { owner: 'teacher', classCode: 'A' }),
    ).toMatchObject({ ok: true, value: { ok: true } })
  })

  it('refuses a teacher, and a due date before today (AC-1, AC-2)', async () => {
    expect(await create('teacher', { owner: 'teacher' })).toEqual({
      ok: true,
      value: { ok: false, error: 'forbidden' },
    })
    expect(
      await create('leader', { owner: 'teacher', dueOn: '2020-01-01' }),
    ).toEqual({ ok: true, value: { ok: false, error: 'due_in_past' } })
  })

  it('shows it to the owner and the controller, never to a teacher not on it', async () => {
    const created = await create('leader', { owner: 'teacher' })
    if (!created.ok || !created.value.ok) throw new Error('create failed')
    const caseId = created.value.value.caseId
    await dbs.owner.query(
      `insert into case_person (school_id, case_id, member_id, role)
       values ($1, $2, $3, 'controller')`,
      [a.id, caseId, id(members, 'controller')],
    )
    expect(await sees('teacher', caseId)).toEqual({ ok: true, value: true })
    expect(await sees('controller', caseId)).toEqual({ ok: true, value: true })
    expect(await sees('outsider', caseId)).toEqual({ ok: true, value: false })
  })

  it('never puts a new follow up owned by someone else in a leader’s inbox (AC-5)', async () => {
    const inbox = (name: string) =>
      withSchool(
        dbs.app.db,
        { userId: id(users, name), slug: a.slug },
        async (tx, scope) =>
          (
            await listInboxCases(tx, {
              memberId: scope.memberId,
              includeNewUnowned: name === 'leader',
              fagligLeder: name === 'leader',
              now: new Date(),
            })
          ).map((c) => c.type),
      )
    // The deputy made two the leader neither owns nor reported; a new deviation like them would wait.
    expect(await inbox('leader')).toEqual({ ok: true, value: [] })
    // The owner is handed every one of theirs.
    const teacher = await inbox('teacher')
    if (!teacher.ok) throw new Error('no inbox')
    expect(teacher.value.length).toBeGreaterThan(0)
    expect(new Set(teacher.value)).toEqual(new Set(['follow_up']))
  })
})
