import { randomUUID } from 'node:crypto'
import {
  followUpCreate,
  moveWithNote,
  sendToControl,
} from '@gront-lys/core/cases'
import { inboxItems } from '@gront-lys/core/inbox'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { createCaseRecord, loadCase, updateCase } from '../src/cases.ts'
import { countInboxCases, listInboxCases } from '../src/inbox.ts'
import { accessActor, withSchool } from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

// Spec 0019, AC-6 and AC-8 on the app role: "Send til kontroll" and the moves out of control
// through `updateCase`, and the inbox SQL's step rule (`viewerRoles`, one row per case, the nav
// count on the same `picked()`).
describe.skipIf(!testEnv)('the inbox and control on the app role', () => {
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
      ['owner', 'teacher'],
      ['controller', 'teacher'],
      ['affected', 'teacher'],
      ['deputy', 'deputy_lead'],
    ] as const) {
      users[name] = await fx.user()
      members[name] = await fx.member({
        schoolId: a.id,
        userId: users[name],
        role,
      })
    }
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function as<T>(
    name: string,
    run: (
      tx: Parameters<Parameters<typeof withSchool>[2]>[0],
      scope: Parameters<Parameters<typeof withSchool>[2]>[1],
    ) => Promise<T>,
  ) {
    return withSchool(
      dbs.app.db,
      { userId: id(users, name), slug: a.slug },
      run,
    )
  }

  async function create(): Promise<string> {
    const caseId = randomUUID()
    const created = await as('leader', (tx, scope) =>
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
              ownerMemberId: id(members, 'owner'),
              owner: { status: 'active' },
              dueOn: '2099-01-01',
              affectedMemberIds: [id(members, 'affected')],
              affected: {
                [id(members, 'affected')]: {
                  status: 'active',
                  role: 'teacher',
                },
              },
            },
            {
              now: new Date(),
              actor: { kind: 'member', memberId: scope.memberId },
            },
          ),
      }),
    )
    if (!created.ok || !created.value.ok) throw new Error('create failed')
    await dbs.owner.query(
      `update case_file set step = 'in_progress', stage = 'in_progress' where id = $1`,
      [caseId],
    )
    return caseId
  }

  function version(caseId: string) {
    return dbs.owner
      .query<{ version: number }>(
        'select version from case_file where id = $1',
        [caseId],
      )
      .then((r) => r.rows[0]?.version ?? 0)
  }

  async function send(by: string, caseId: string, controller: string) {
    const expectedVersion = await version(caseId)
    return as(by, (tx, scope) =>
      updateCase(tx, {
        caseId,
        actor: accessActor(scope),
        action: { key: 'changeStep' },
        act: (state) =>
          sendToControl(
            state,
            {
              expectedVersion,
              controllerMemberId: id(members, controller),
              controller: { status: 'active' },
            },
            {
              now: new Date(),
              actor: { kind: 'member', memberId: scope.memberId },
            },
          ),
      }),
    )
  }

  async function move(
    by: string,
    caseId: string,
    to: 'in_progress' | 'closed',
    extra: { reason?: string; note?: string } = {},
  ) {
    const expectedVersion = await version(caseId)
    return as(by, async (tx, scope) => {
      const moved = await updateCase(tx, {
        caseId,
        actor: accessActor(scope),
        action: { key: 'changeStep' },
        act: (state) =>
          moveWithNote(
            state,
            {
              target: { kind: 'step', to },
              expectedVersion,
              reason: extra.reason,
              note: extra.note
                ? { id: randomUUID(), text: extra.note }
                : undefined,
            },
            {
              now: new Date(),
              actor: { kind: 'member', memberId: scope.memberId },
            },
          ),
      })
      return {
        ok: moved.ok,
        error: moved.ok ? undefined : moved.error,
        stillSees: (await loadCase(tx, { caseId })).ok,
      }
    })
  }

  function controllers(caseId: string) {
    return dbs.owner
      .query<{ member_id: string }>(
        `select member_id from case_person where case_id = $1 and role = 'controller'`,
        [caseId],
      )
      .then((r) => r.rows.map((row) => row.member_id))
  }

  function events(caseId: string) {
    return dbs.owner
      .query<{ kind: string; role: string | null; actor: string }>(
        `select kind, body ->> 'role' as role, actor_member_id as actor from case_event
         where case_id = $1 order by created_at, id`,
        [caseId],
      )
      .then((r) => r.rows)
  }

  function inbox(name: string) {
    return as(name, async (tx, scope) => {
      const input = {
        memberId: scope.memberId,
        includeNewUnowned: name === 'leader' || name === 'deputy',
        fagligLeder: name === 'leader',
        now: new Date(),
      }
      const cases = await listInboxCases(tx, input)
      return {
        cases,
        count: await countInboxCases(tx, input),
        items: inboxItems(cases, {
          viewer: {
            memberId: scope.memberId,
            role: scope.role,
            deputyAreas: [],
          },
          now: new Date(),
        }),
      }
    })
  }

  it('sends to control: one controller and the step in one write, for the owner (AC-6)', async () => {
    const caseId = await create()
    const sent = await send('owner', caseId, 'controller')
    expect(sent.ok && sent.value.ok).toBe(true)
    const { rows } = await dbs.owner.query(
      'select step, stage from case_file where id = $1',
      [caseId],
    )
    expect(rows).toEqual([{ step: 'for_control', stage: 'in_progress' }])
    expect(await controllers(caseId)).toEqual([id(members, 'controller')])
    expect((await events(caseId)).slice(-2)).toEqual([
      {
        kind: 'person_added',
        role: 'controller',
        actor: id(members, 'owner'),
      },
      { kind: 'step_changed', role: null, actor: id(members, 'owner') },
    ])
  })

  it('refuses the owner as controller, and anyone but the owner or a leader (AC-6)', async () => {
    const caseId = await create()
    expect(await send('owner', caseId, 'owner')).toEqual({
      ok: true,
      value: { ok: false, error: 'controller_is_owner' },
    })
    expect(await send('affected', caseId, 'controller')).toEqual({
      ok: true,
      value: { ok: false, error: 'forbidden' },
    })
    expect(await controllers(caseId)).toEqual([])
  })

  it('puts the follow up in the controller’s inbox as "Til kontroll", once, and the count agrees (AC-8)', async () => {
    const caseId = await create()
    await send('leader', caseId, 'controller')
    const mine = await inbox('controller')
    if (!mine.ok) throw new Error('no inbox')
    const row = mine.value.cases.find((c) => c.id === caseId)
    expect(row?.viewerRoles).toEqual(['controller'])
    expect(mine.value.cases.filter((c) => c.id === caseId)).toHaveLength(1)
    expect(mine.value.count).toBe(mine.value.cases.length)
    expect(mine.value.items.find((i) => i.caseId === caseId)).toMatchObject({
      group: 'kontroll',
      action: 'kontroller',
      reason: { kind: 'for_control' },
    })
    // The owner keeps it as their own work; the affected teacher and the other leaders do not get it.
    const owner = await inbox('owner')
    if (!owner.ok) throw new Error('no inbox')
    expect(
      owner.value.items.find((i) => i.caseId === caseId)?.reason.kind,
    ).toBe('handling')
    expect(owner.value.count).toBe(owner.value.cases.length)
    for (const name of ['affected', 'leader', 'deputy']) {
      const other = await inbox(name)
      if (!other.ok) throw new Error('no inbox')
      expect(
        other.value.cases.map((c) => c.id),
        name,
      ).not.toContain(caseId)
      expect(other.value.count, name).toBe(other.value.cases.length)
    }
  })

  it('a controller at another step gets no inbox row', async () => {
    const caseId = await create()
    await dbs.owner.query(
      `insert into case_person (school_id, case_id, member_id, role)
       values ($1, $2, $3, 'controller')`,
      [a.id, caseId, id(members, 'deputy')],
    )
    const deputy = await inbox('deputy')
    if (!deputy.ok) throw new Error('no inbox')
    expect(deputy.value.cases.map((c) => c.id)).not.toContain(caseId)
  })

  it('the owner may not move it out of control; the controller sends it back with a reason and leaves (AC-6)', async () => {
    const caseId = await create()
    await send('owner', caseId, 'controller')
    expect(await move('owner', caseId, 'closed')).toEqual({
      ok: true,
      value: { ok: false, error: 'forbidden', stillSees: true },
    })
    expect(await move('controller', caseId, 'in_progress')).toEqual({
      ok: true,
      value: { ok: false, error: 'reason_required', stillSees: true },
    })
    // The controller removes their own place and may then no longer see the case.
    expect(
      await move('controller', caseId, 'in_progress', {
        reason: 'Mangler dokumentasjon',
        note: 'Se punkt 2',
      }),
    ).toEqual({
      ok: true,
      value: { ok: true, error: undefined, stillSees: false },
    })
    expect(await controllers(caseId)).toEqual([])
    const by = id(members, 'controller')
    expect((await events(caseId)).slice(-3)).toEqual([
      { kind: 'step_changed', role: null, actor: by },
      { kind: 'person_removed', role: 'controller', actor: by },
      { kind: 'note_added', role: null, actor: by },
    ])
    const controller = await inbox('controller')
    if (!controller.ok) throw new Error('no inbox')
    expect(controller.value.cases.map((c) => c.id)).not.toContain(caseId)
  })

  it('the controller approves and closes, with a note, and leaves; a fresh send picks again (AC-6, AC-7)', async () => {
    const caseId = await create()
    await send('owner', caseId, 'controller')
    expect(
      await move('controller', caseId, 'closed', { note: 'Godkjent' }),
    ).toEqual({
      ok: true,
      value: { ok: true, error: undefined, stillSees: false },
    })
    const { rows } = await dbs.owner.query(
      'select step, stage from case_file where id = $1',
      [caseId],
    )
    expect(rows).toEqual([{ step: 'closed', stage: 'closed' }])
    expect(await controllers(caseId)).toEqual([])
  })

  it('a leader of the case may also move it out of control', async () => {
    const caseId = await create()
    await send('owner', caseId, 'controller')
    expect(
      await move('leader', caseId, 'in_progress', { reason: 'Mer arbeid' }),
    ).toEqual({
      ok: true,
      value: { ok: true, error: undefined, stillSees: true },
    })
    expect(await controllers(caseId)).toEqual([])
    // Back in work, a new send picks a controller afresh.
    expect(await send('owner', caseId, 'deputy')).toMatchObject({
      ok: true,
      value: { ok: true },
    })
    expect(await controllers(caseId)).toEqual([id(members, 'deputy')])
  })
})
