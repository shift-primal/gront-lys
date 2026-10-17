import { randomUUID } from 'node:crypto'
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
  saveDeviationSectionAction,
} from '../../../src/features/cases/actions.ts'
import {
  addDeviationEntryAction,
  changeCasePersonAction,
} from '../../../src/features/cases/entry-actions.ts'
import { createFollowUpAction } from '../../../src/features/cases/follow-up-actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0019, AC-3 and AC-4 on the app role, under RLS: a follow up's description, subtasks and
// progress through spec 0018's section and entry server functions. Who reads and writes each,
// ticking with the section version (`stale` when someone saved first), a repeated tick that
// writes nothing, and `doneOn` from the server's clock.
describe.skipIf(!testEnv)('the follow up sections on the app role', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  const users: Record<string, string> = {}
  const members: Record<string, string> = {}
  let reference: string
  let caseId: string
  const a = randomUUID()
  const b = randomUUID()
  const c = randomUUID()

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    for (const [name, role] of Object.entries({
      leader: 'faglig_leder',
      owner: 'teacher',
      affected: 'teacher',
      controller: 'teacher',
      other: 'teacher',
    })) {
      users[name] = await fx.user()
      members[name] = await fx.member({
        schoolId: school.id,
        userId: users[name],
        role,
      })
    }
    const created = await runSchoolAction(deps('leader'), {
      action: 'case.create',
      data: {
        slug: school.slug,
        id: randomUUID(),
        title: 'Øv på speilrutinen',
        ownerMemberId: members.owner ?? '',
        dueOn: '2099-06-01',
      },
      handler: createFollowUpAction,
    })
    if (!created.ok) throw new Error('the leader creates the follow up')
    reference = created.value.reference
    const leaderPage = await page('leader')
    if (!leaderPage) throw new Error('the leader reads the follow up')
    caseId = leaderPage.caseId
    const added = await runSchoolAction(deps('leader'), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId,
        memberId: members.affected ?? '',
        role: 'affected' as const,
        add: true,
      },
      handler: changeCasePersonAction,
    })
    if (!added.ok) throw new Error('the leader adds the affected teacher')
    // "Send til kontroll" comes with the next milestone; the controller is set as it would set it.
    await dbs.owner.query(
      `insert into case_person (school_id, case_id, member_id, role)
       values ($1, $2, $3, 'controller')`,
      [school.id, caseId, members.controller],
    )
    await dbs.owner.query(
      `update case_file set step = 'for_control', stage = 'in_progress' where id = $1`,
      [caseId],
    )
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

  async function page(name: string): Promise<CasePageData | undefined> {
    const read = await runSchoolAction(deps(name), {
      action: 'case.read',
      data: { slug: school.slug, reference },
      handler: caseByReferenceAction,
    })
    return read.ok ? read.value : undefined
  }

  function saveDoc(
    name: string,
    key: 'description' | 'subtasks',
    content: Record<string, unknown>,
    expectedSectionVersion?: number,
  ) {
    return runSchoolAction(deps(name), {
      action: 'case.update',
      data: { slug: school.slug, caseId, key, content, expectedSectionVersion },
      handler: saveDeviationSectionAction,
    })
  }

  function progress(name: string, text: string) {
    return runSchoolAction(deps(name), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId,
        id: randomUUID(),
        key: 'progress',
        content: { text },
      },
      handler: addDeviationEntryAction,
    })
  }

  async function sectionSaves(): Promise<number> {
    const { rows } = await dbs.owner.query(
      `select count(*)::int as n from case_event
       where case_id = $1 and kind = 'section_saved' and section_key = 'subtasks'`,
      [caseId],
    )
    return (rows[0] as { n: number }).n
  }

  async function stored(): Promise<unknown> {
    const { rows } = await dbs.owner.query(
      `select content, version from case_section where case_id = $1 and section_key = 'subtasks'`,
      [caseId],
    )
    return rows[0]
  }

  it('gives the three sections to the leader, owner, affected teacher and controller, and writes only to their writers (AC-3)', async () => {
    for (const name of ['leader', 'owner']) {
      const p = await page(name)
      expect(p?.followUpDescription?.canSave, name).toBe(true)
      expect(p?.subtasks?.canSave, name).toBe(true)
      expect(
        p?.entrySections.map((s) => [s.key, s.canAdd]),
        name,
      ).toEqual([['progress', true]])
      // A follow up has no deviation sections.
      expect(p?.description, name).toBeUndefined()
      expect(p?.parties, name).toBeUndefined()
    }
    const controller = await page('controller')
    expect(controller?.followUpDescription?.canSave).toBe(false)
    expect(controller?.subtasks?.canSave).toBe(false)
    expect(controller?.entrySections.map((s) => [s.key, s.canAdd])).toEqual([
      ['progress', true],
    ])
    const affected = await page('affected')
    expect(affected?.followUpDescription?.canSave).toBe(false)
    expect(affected?.subtasks?.canSave).toBe(false)
    expect(affected?.entrySections.map((s) => [s.key, s.canAdd])).toEqual([
      ['progress', false],
    ])
    // The teacher sees that it concerns them, not who else it concerns.
    expect(affected?.people).toEqual([
      { memberId: members.affected, role: 'affected' },
    ])
    // The controller sees everyone on it: the reporter, the affected teacher and themself.
    expect(controller?.people.map((p) => p.role).sort()).toEqual([
      'affected',
      'controller',
      'reporter',
    ])
    expect(await page('other')).toBeUndefined()
  })

  it('saves the description for the owner, refusing a future found date and every other writer (AC-3)', async () => {
    const today = osloDay(new Date())
    expect(
      await saveDoc('owner', 'description', {
        text: 'Tre økter',
        foundOn: today,
      }),
    ).toMatchObject({ ok: true, value: { sectionVersion: 1 } })
    expect(
      await saveDoc(
        'owner',
        'description',
        { text: 'Tre økter', foundOn: '2999-01-01' },
        1,
      ),
    ).toEqual({ ok: false, error: 'date_in_future' })
    for (const name of ['controller', 'affected']) {
      expect(
        await saveDoc(name, 'description', { text: 'Mitt forslag' }, 1),
        name,
      ).toEqual({ ok: false, error: 'forbidden' })
    }
    expect((await page('affected'))?.followUpDescription?.content).toEqual({
      text: 'Tre økter',
      foundOn: today,
    })
  })

  it('ticks with the section version, sets doneOn from the server, and answers stale to a second save on the old version (AC-4)', async () => {
    const first = await saveDoc('owner', 'subtasks', {
      items: [
        { id: a, text: 'Les rutinen', done: false },
        { id: b, text: 'Øv i bilen', dueOn: '2099-01-01', done: false },
      ],
    })
    expect(first).toMatchObject({ ok: true, value: { sectionVersion: 1 } })

    // The leader ticks "Les rutinen"; a date the client sends is ignored.
    const ticked = await saveDoc(
      'leader',
      'subtasks',
      {
        items: [
          { id: a, text: 'Les rutinen', done: true, doneOn: '2020-01-01' },
          { id: b, text: 'Øv i bilen', dueOn: '2099-01-01', done: false },
        ],
      },
      1,
    )
    expect(ticked).toMatchObject({ ok: true, value: { sectionVersion: 2 } })
    expect(await stored()).toEqual({
      version: 2,
      content: {
        items: [
          { id: a, text: 'Les rutinen', doneOn: osloDay(new Date()) },
          { id: b, text: 'Øv i bilen', dueOn: '2099-01-01' },
        ],
      },
    })

    // The owner, still on version 1, ticks "Øv i bilen": someone saved first.
    const stale = await saveDoc(
      'owner',
      'subtasks',
      {
        items: [
          { id: a, text: 'Les rutinen', done: false },
          { id: b, text: 'Øv i bilen', dueOn: '2099-01-01', done: true },
        ],
      },
      1,
    )
    expect(stale).toMatchObject({ ok: false, error: 'stale' })
    expect((await stored()) as { version: number }).toMatchObject({
      version: 2,
    })
  })

  it('makes a repeated tick an empty change, even on the old version (AC-4)', async () => {
    const before = await sectionSaves()
    const again = await saveDoc(
      'owner',
      'subtasks',
      {
        items: [
          { id: a, text: 'Les rutinen', done: true },
          { id: b, text: 'Øv i bilen', dueOn: '2099-01-01', done: false },
        ],
      },
      1,
    )
    expect(again.ok).toBe(true)
    expect(await sectionSaves()).toBe(before)
    expect((await stored()) as { version: number }).toMatchObject({
      version: 2,
    })
  })

  it('lets the controller and the affected teacher not tick, and the list shrink and reorder for the owner (AC-4)', async () => {
    const tick = {
      items: [
        { id: a, text: 'Les rutinen', done: true },
        { id: b, text: 'Øv i bilen', dueOn: '2099-01-01', done: true },
      ],
    }
    for (const name of ['controller', 'affected']) {
      expect(await saveDoc(name, 'subtasks', tick, 2), name).toEqual({
        ok: false,
        error: 'forbidden',
      })
    }
    const doneOn = osloDay(new Date())
    const reordered = await saveDoc(
      'owner',
      'subtasks',
      {
        items: [
          { id: c, text: 'Skriv kort referat', done: false },
          { id: a, text: 'Les rutinen', done: true },
        ],
      },
      2,
    )
    expect(reordered).toMatchObject({ ok: true, value: { sectionVersion: 3 } })
    expect((await page('controller'))?.subtasks?.content).toEqual({
      items: [
        { id: c, text: 'Skriv kort referat' },
        { id: a, text: 'Les rutinen', doneOn },
      ],
    })
    // Too many, or a repeated id, is refused whole.
    expect(
      await saveDoc(
        'owner',
        'subtasks',
        {
          items: [
            { id: c, text: 'x', done: false },
            { id: c, text: 'y', done: false },
          ],
        },
        3,
      ),
    ).toEqual({ ok: false, error: 'invalid_content' })
  })

  it('takes progress from the owner, a leader and the controller, never the affected teacher (AC-3)', async () => {
    expect((await progress('owner', 'Første økt holdt')).ok).toBe(true)
    expect((await progress('controller', 'Så økt to')).ok).toBe(true)
    expect((await progress('leader', 'Bra')).ok).toBe(true)
    expect(await progress('affected', 'Jeg er ferdig')).toEqual({
      ok: false,
      error: 'forbidden',
    })
    const entries = (await page('affected'))?.entrySections[0]?.entries ?? []
    expect(entries.map((e) => e.text)).toEqual([
      'Første økt holdt',
      'Så økt to',
      'Bra',
    ])
  })
})
