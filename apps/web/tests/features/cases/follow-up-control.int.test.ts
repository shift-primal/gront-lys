import { randomUUID } from 'node:crypto'
import { nesteCount } from '@gront-lys/core/inbox'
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
  updateCaseFieldsAction,
} from '../../../src/features/cases/actions.ts'
import { changeCasePersonAction } from '../../../src/features/cases/entry-actions.ts'
import {
  createFollowUpAction,
  sendFollowUpToControlAction,
} from '../../../src/features/cases/follow-up-actions.ts'
import {
  myInboxAction,
  myInboxCountAction,
} from '../../../src/features/inbox/actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0019, AC-6 to AC-8 through the server function bodies, on the app role under RLS: "Send
// til kontroll", "Send tilbake" and "Godkjenn og lukk", what each viewer is offered, the
// refusals (the owner as controller, a raw move into control, the controller by hand, the
// controller as owner), and the controller's "Til kontroll" in the inbox and the nav count.
describe.skipIf(!testEnv)('follow up control on the app role', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  const users: Record<string, string> = {}
  const members: Record<string, string> = {}

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    for (const [name, role] of Object.entries({
      leader: 'faglig_leder',
      owner: 'teacher',
      affected: 'teacher',
      controller: 'teacher',
      office: 'office',
    })) {
      users[name] = await fx.user()
      members[name] = await fx.member({
        schoolId: school.id,
        userId: users[name],
        role,
      })
    }
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function member(name: string): string {
    const id = members[name]
    if (!id) throw new Error(`no ${name}`)
    return id
  }

  function deps(name: string): SchoolDeps {
    return {
      db: dbs.app.db,
      resolveSession: async () => signedInAs(users[name]),
      logger: { warn: () => {} },
    }
  }

  // A follow up owned by the owner, concerning the affected teacher, already in work.
  async function inWork(): Promise<string> {
    const created = await runSchoolAction(deps('leader'), {
      action: 'case.create',
      data: {
        slug: school.slug,
        id: randomUUID(),
        title: 'Øv på speilrutinen',
        ownerMemberId: member('owner'),
        dueOn: '2099-06-01',
        affectedMemberIds: [member('affected')],
      },
      handler: createFollowUpAction,
    })
    if (!created.ok) throw new Error('the leader creates the follow up')
    const reference = created.value.reference
    const opened = await page('owner', reference)
    if (!opened) throw new Error('the owner reads it')
    const started = await move('owner', reference, 'in_progress')
    if (!started.ok) throw new Error('the owner starts it')
    return reference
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

  async function current(reference: string): Promise<CasePageData> {
    const p = await page('leader', reference)
    if (!p) throw new Error('the leader reads every follow up')
    return p
  }

  async function move(
    name: string,
    reference: string,
    to: string,
    extra: { reason?: string; note?: string } = {},
  ) {
    const c = await current(reference)
    return runSchoolAction(deps(name), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId: c.caseId,
        expectedVersion: c.version,
        to,
        reason: extra.reason,
        ...(extra.note ? { note: extra.note, noteId: randomUUID() } : {}),
      },
      handler: moveCaseAction,
    })
  }

  async function send(name: string, reference: string, controller: string) {
    const c = await current(reference)
    return runSchoolAction(deps(name), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId: c.caseId,
        expectedVersion: c.version,
        controllerMemberId: controller,
      },
      handler: sendFollowUpToControlAction,
    })
  }

  async function controllersOf(reference: string): Promise<string[]> {
    const c = await current(reference)
    return c.people
      .filter((p) => p.role === 'controller')
      .map((p) => p.memberId)
  }

  it('offers "Send til kontroll" to the owner and a leader in work, with every active member but the owner (AC-6)', async () => {
    const reference = await inWork()
    for (const name of ['owner', 'leader']) {
      const p = await page(name, reference)
      expect(p?.offered.sendToControl, name).toBe(true)
      const ids = p?.controllerOptions?.map((o) => o.id) ?? []
      expect(ids, name).not.toContain(member('owner'))
      expect(ids, name).toEqual(
        expect.arrayContaining([
          member('leader'),
          member('controller'),
          member('office'),
        ]),
      )
    }
    const affected = await page('affected', reference)
    expect(affected?.offered.sendToControl).toBe(false)
    expect(affected?.controllerOptions).toBeUndefined()
    // Not before work starts, and never by the generic "Neste steg".
    expect(
      (await current(reference)).offered.moves.map((m) => m.to),
    ).not.toContain('for_control')
  })

  it('refuses the owner as controller, an unknown member, a sender who is neither owner nor leader, and a raw move into control (AC-6)', async () => {
    const reference = await inWork()
    expect(await send('owner', reference, member('owner'))).toEqual({
      ok: false,
      error: 'controller_is_owner',
    })
    expect(await send('owner', reference, randomUUID())).toEqual({
      ok: false,
      error: 'member_not_found',
    })
    expect(
      await send('affected', reference, member('controller')),
    ).toMatchObject({ ok: false, error: 'forbidden' })
    expect(await move('owner', reference, 'for_control')).toEqual({
      ok: false,
      error: 'invalid_transition',
    })
    expect(await controllersOf(reference)).toEqual([])
    expect((await current(reference)).step).toBe('in_progress')
  })

  it('sends to control, then only the controller and a leader may move it out; the owner may not close (AC-6)', async () => {
    const reference = await inWork()
    expect(await send('owner', reference, member('controller'))).toEqual({
      ok: true,
      value: { step: 'for_control' },
    })
    expect(await controllersOf(reference)).toEqual([member('controller')])
    const owner = await page('owner', reference)
    expect(owner?.offered.moves).toEqual([])
    expect(owner?.offered.sendToControl).toBe(false)
    const controller = await page('controller', reference)
    expect(controller?.offered.moves.map((m) => [m.to, m.needsReason])).toEqual(
      [
        ['in_progress', true],
        ['closed', false],
      ],
    )
    expect(await move('owner', reference, 'closed')).toMatchObject({
      ok: false,
      error: 'forbidden',
    })
    expect(await move('affected', reference, 'closed')).toMatchObject({
      ok: false,
      error: 'forbidden',
    })
  })

  it('the controller is set by "Send til kontroll" alone: no person change adds or removes it, and the owner never becomes the controller (AC-6)', async () => {
    const reference = await inWork()
    await send('owner', reference, member('controller'))
    const c = await current(reference)
    for (const add of [true, false]) {
      expect(
        await runSchoolAction(deps('leader'), {
          action: 'case.update',
          data: {
            slug: school.slug,
            caseId: c.caseId,
            memberId: member(add ? 'office' : 'controller'),
            role: 'controller' as const,
            add,
          },
          handler: changeCasePersonAction,
        }),
      ).toMatchObject({ ok: false, error: 'forbidden' })
    }
    expect(
      await runSchoolAction(deps('leader'), {
        action: 'case.update',
        data: {
          slug: school.slug,
          caseId: c.caseId,
          expectedVersion: c.version,
          fields: { ownerMemberId: member('controller') },
        },
        handler: updateCaseFieldsAction,
      }),
    ).toEqual({ ok: false, error: 'controller_is_owner' })
    expect(await controllersOf(reference)).toEqual([member('controller')])
  })

  it('lands in the controller’s inbox as "Til kontroll", once, and the nav count agrees (AC-8)', async () => {
    const reference = await inWork()
    await send('leader', reference, member('controller'))
    const inbox = await runSchoolAction(deps('controller'), {
      action: 'case.list',
      data: { slug: school.slug },
      handler: myInboxAction,
    })
    if (!inbox.ok) throw new Error('the controller reads their inbox')
    const mine = inbox.value.items.filter((i) => i.reference === reference)
    expect(mine).toHaveLength(1)
    expect(mine[0]).toMatchObject({
      group: 'kontroll',
      badge: { kind: 'for_control' },
      reason: { kind: 'for_control' },
      action: 'kontroller',
    })
    const count = await runSchoolAction(deps('controller'), {
      action: 'case.list',
      data: { slug: school.slug },
      handler: myInboxCountAction,
    })
    expect(count).toEqual({
      ok: true,
      value: {
        count: nesteCount(inbox.value.items, undefined, inbox.value.now),
      },
    })
    // The affected teacher is not asked to check it.
    const affected = await runSchoolAction(deps('affected'), {
      action: 'case.list',
      data: { slug: school.slug },
      handler: myInboxAction,
    })
    if (!affected.ok) throw new Error('the affected teacher reads their inbox')
    expect(affected.value.items.map((i) => i.reference)).not.toContain(
      reference,
    )
  })

  it('"Send tilbake" needs "Hva må gjøres?", removes the controller, and the controller leaves the case (AC-6)', async () => {
    const reference = await inWork()
    await send('owner', reference, member('controller'))
    expect(await move('controller', reference, 'in_progress')).toMatchObject({
      ok: false,
      error: 'reason_required',
    })
    expect(
      await move('controller', reference, 'in_progress', {
        reason: 'Mangler referat fra veiledningen',
        note: 'Se punkt 2',
      }),
    ).toEqual({
      ok: true,
      value: { step: 'in_progress', stage: 'in_progress', visible: false },
    })
    expect(await controllersOf(reference)).toEqual([])
    expect(await page('controller', reference)).toBeUndefined()
    // The owner sees the reason on the timeline, and the controller's note.
    const owner = await page('owner', reference)
    expect(owner?.events.slice(0, 3).map((e) => e.kind)).toEqual([
      'note_added',
      'person_removed',
      'step_changed',
    ])
    expect(owner?.events.find((e) => e.kind === 'step_changed')?.reason).toBe(
      'Mangler referat fra veiledningen',
    )
    // Back in work, it may go to control again, picking a controller afresh.
    expect(owner?.offered.sendToControl).toBe(true)
  })

  it('"Godkjenn og lukk" closes it and removes the controller; a leader may do it too (AC-6)', async () => {
    const reference = await inWork()
    await send('owner', reference, member('controller'))
    expect(
      await move('controller', reference, 'closed', { note: 'Godkjent' }),
    ).toEqual({
      ok: true,
      value: { step: 'closed', stage: 'closed', visible: false },
    })
    expect(await controllersOf(reference)).toEqual([])
    const second = await inWork()
    await send('owner', second, member('office'))
    expect(await move('leader', second, 'closed')).toEqual({
      ok: true,
      value: { step: 'closed', stage: 'closed', visible: true },
    })
    expect(await controllersOf(second)).toEqual([])
  })

  // The review of milestone 3: a repeat of the controller's move (the first answer lost) finds
  // no event to replay under RLS and answers `not_found`, which the dialog reads as having left
  // the case (`leftCase`). Nothing is written twice. A leader's repeat replays the first answer.
  it('a repeated move out of control answers not_found for the controller who left, and writes nothing twice (AC-6)', async () => {
    for (const [to, extra] of [
      ['in_progress', { reason: 'Mangler referat' }],
      ['closed', {}],
    ] as const) {
      const reference = await inWork()
      await send('owner', reference, member('controller'))
      const c = await current(reference)
      const data = {
        slug: school.slug,
        caseId: c.caseId,
        expectedVersion: c.version,
        to,
        ...extra,
        note: 'Sendt to ganger',
        noteId: randomUUID(),
      }
      const again = () =>
        runSchoolAction(deps('controller'), {
          action: 'case.update',
          data,
          handler: moveCaseAction,
        })
      expect(await again(), to).toEqual({
        ok: true,
        value: { step: to, stage: to, visible: false },
      })
      expect(await again(), to).toEqual({ ok: false, error: 'not_found' })
      const after = await current(reference)
      expect(after.version, to).toBe(c.version + 1)
      expect(
        after.events.filter((e) => e.kind === 'note_added'),
        to,
      ).toHaveLength(1)
    }
    const reference = await inWork()
    await send('owner', reference, member('controller'))
    const c = await current(reference)
    const data = {
      slug: school.slug,
      caseId: c.caseId,
      expectedVersion: c.version,
      to: 'closed',
      note: 'Godkjent',
      noteId: randomUUID(),
    }
    const run = () =>
      runSchoolAction(deps('leader'), {
        action: 'case.update',
        data,
        handler: moveCaseAction,
      })
    const first = await run()
    expect(first).toEqual({
      ok: true,
      value: { step: 'closed', stage: 'closed', visible: true },
    })
    expect(await run()).toEqual(first)
  })

  it('closes straight from work without control for the owner (AC-7)', async () => {
    const reference = await inWork()
    expect(await move('owner', reference, 'closed')).toEqual({
      ok: true,
      value: { step: 'closed', stage: 'closed', visible: true },
    })
  })
})
