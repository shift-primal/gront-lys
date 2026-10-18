import { randomUUID } from 'node:crypto'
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
  reportDeviationAction,
} from '../../../src/features/cases/actions.ts'
import { changeCasePersonAction } from '../../../src/features/cases/entry-actions.ts'
import {
  createFollowUpAction,
  followUpOptionsAction,
  type NewFollowUpData,
} from '../../../src/features/cases/follow-up-actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0019, AC-9 to AC-11 on the app role, under RLS: "Opprett tiltak" from a deviation, its
// prefill, the `created_from` link with `link_added` on both cases, the error order (a hidden
// source, then forbidden, then cannot_spawn) with no number taken on a refusal, a replay that
// writes no second link, and "Koblede saker" and the link lines only for who sees both ends.
describe.skipIf(!testEnv)('follow ups made from a deviation', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let classCode: string
  let deviationId: string
  const users: Record<string, string> = {}
  const members: Record<string, string> = {}
  const firstId = randomUUID()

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
      reporter: 'teacher',
      colleague: 'teacher',
      outsider: 'teacher',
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
    details: Partial<NewFollowUpData>,
    id = randomUUID(),
  ) {
    return runSchoolAction(deps(name), {
      action: 'case.create',
      data: {
        slug: school.slug,
        id,
        title: 'Øv på speilrutinen',
        ownerMemberId: members[name] ?? '',
        dueOn: '2099-06-01',
        ...details,
      },
      handler: createFollowUpAction,
    })
  }

  function options(name: string, sourceCaseId: string) {
    return runSchoolAction(deps(name), {
      action: 'case.create',
      data: { slug: school.slug, sourceCaseId },
      handler: followUpOptionsAction,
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

  async function scalar(query: string, values: unknown[]): Promise<number> {
    const { rows } = await dbs.owner.query(query, values)
    return (rows[0] as { n: number }).n
  }

  const followUps = () =>
    scalar(
      `select count(*)::int as n from case_file where school_id = $1 and type = 'follow_up'`,
      [school.id],
    )
  const lastNumber = () =>
    scalar(
      `select coalesce(max(last_number), 0)::int as n from case_counter
       where school_id = $1 and type = 'follow_up'`,
      [school.id],
    )
  const links = () =>
    scalar('select count(*)::int as n from case_link where school_id = $1', [
      school.id,
    ])
  const linkEvents = () =>
    scalar(
      `select count(*)::int as n from case_event where school_id = $1 and kind = 'link_added'`,
      [school.id],
    )
  const version = (caseId: string) =>
    scalar('select version as n from case_file where id = $1', [caseId])

  it('offers "Opprett tiltak" to a leader of the deviation only (AC-10)', async () => {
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
        memberId: member('colleague'),
        role: 'affected' as const,
        add: true,
      },
      handler: changeCasePersonAction,
    })
    expect(added.ok).toBe(true)
    // A former member left on the case is no teacher the follow up may concern.
    await dbs.owner.query(
      `insert into case_person (school_id, case_id, member_id, role)
       values ($1, $2, $3, 'affected')`,
      [school.id, deviationId, member('former')],
    )
    expect(asLeader.canSpawn).toBe(true)
    expect(asLeader.links).toEqual([])
    expect((await page('reporter', 'AVV-1'))?.canSpawn).toBe(false)
  })

  it('fills in the class and the active affected teachers, leaving the title empty (AC-10)', async () => {
    const answer = await options('leader', deviationId)
    if (!answer.ok) throw new Error('refused')
    expect(answer.value.source).toEqual({
      caseId: deviationId,
      reference: 'AVV-1',
      title: 'Nesten kollisjon',
      classCode,
      affectedMemberIds: [member('colleague')],
    })
    expect(await options('reporter', deviationId)).toEqual({
      ok: false,
      error: 'forbidden',
    })
    expect(await options('leader', randomUUID())).toEqual({
      ok: false,
      error: 'not_found',
    })
  })

  it('refuses a hidden source, then a creator who leads nothing, and takes no number (AC-10)', async () => {
    // The outsider cannot see the deviation; that answers before their lack of rights.
    expect(await create('outsider', { sourceCaseId: deviationId })).toEqual({
      ok: false,
      error: 'not_found',
    })
    expect(await create('leader', { sourceCaseId: randomUUID() })).toEqual({
      ok: false,
      error: 'not_found',
    })
    // The reporter sees the deviation but leads nothing.
    expect(await create('reporter', { sourceCaseId: deviationId })).toEqual({
      ok: false,
      error: 'forbidden',
    })
    expect(await followUps()).toBe(0)
    expect(await lastNumber()).toBe(0)
    expect(await links()).toBe(0)
  })

  it('creates the follow up and the link, with link_added on both cases and no new version (AC-9, AC-10)', async () => {
    const before = await version(deviationId)
    const answer = await create(
      'leader',
      {
        sourceCaseId: deviationId,
        classCode,
        affectedMemberIds: [member('colleague')],
      },
      firstId,
    )
    expect(answer).toEqual({ ok: true, value: { reference: 'TIL-1' } })
    const { rows } = await dbs.owner.query(
      'select from_case_id, to_case_id, kind from case_link where school_id = $1',
      [school.id],
    )
    expect(rows).toEqual([
      { from_case_id: firstId, to_case_id: deviationId, kind: 'created_from' },
    ])
    expect(await version(deviationId)).toBe(before)
    const events = await dbs.owner.query(
      `select case_id, body from case_event
       where school_id = $1 and kind = 'link_added' order by case_id = $2 desc`,
      [school.id, firstId],
    )
    expect(events.rows).toEqual([
      { case_id: firstId, body: { caseId: deviationId, kind: 'created_from' } },
      { case_id: deviationId, body: { caseId: firstId, kind: 'created_from' } },
    ])
  })

  it('answers a replay with the first follow up and writes no second link (AC-10)', async () => {
    expect(
      await create('leader', { sourceCaseId: deviationId }, firstId),
    ).toEqual({ ok: true, value: { reference: 'TIL-1' } })
    expect(await links()).toBe(1)
    expect(await linkEvents()).toBe(2)
  })

  it('refuses forbidden before cannot_spawn on a follow up as the source, and takes no number (AC-10)', async () => {
    // The colleague is affected on TIL-1, so sees it, but leads nothing.
    expect(await create('colleague', { sourceCaseId: firstId })).toEqual({
      ok: false,
      error: 'forbidden',
    })
    expect(await create('leader', { sourceCaseId: firstId })).toEqual({
      ok: false,
      error: 'cannot_spawn',
    })
    expect(await options('leader', firstId)).toEqual({
      ok: false,
      error: 'cannot_spawn',
    })
    expect(await lastNumber()).toBe(1)
  })

  it('shows "Koblede saker" and the link lines on both cases to the leader (AC-11)', async () => {
    const deviation = await page('leader', 'AVV-1')
    expect(deviation?.links).toEqual([
      expect.objectContaining({
        reference: 'TIL-1',
        direction: 'incoming',
        kind: 'created_from',
        type: 'follow_up',
        title: 'Øv på speilrutinen',
        step: 'open',
      }),
    ])
    expect(
      deviation?.events.find((e) => e.kind === 'link_added')?.link,
    ).toEqual({
      reference: 'TIL-1',
      direction: 'incoming',
      kind: 'created_from',
      type: 'follow_up',
    })
    const followUp = await page('leader', 'TIL-1')
    expect(followUp?.links).toEqual([
      expect.objectContaining({
        reference: 'AVV-1',
        direction: 'outgoing',
        type: 'deviation',
        step: 'reported',
      }),
    ])
    expect(followUp?.canSpawn).toBe(false)
  })

  it('hides the link and its line from a reporter who cannot see the follow up (AC-9, AC-11)', async () => {
    const asReporter = await page('reporter', 'AVV-1')
    if (!asReporter) throw new Error('the reporter reads their deviation')
    expect(asReporter.links).toEqual([])
    expect(asReporter.events.some((e) => e.kind === 'link_added')).toBe(false)
    expect(JSON.stringify(asReporter)).not.toContain('TIL-1')
    expect(JSON.stringify(asReporter)).not.toContain(firstId)
  })

  it('gives a teacher the follow up concerns no way to the deviation behind it (AC-9)', async () => {
    const second = await create('leader', {
      sourceCaseId: deviationId,
      affectedMemberIds: [member('outsider')],
    })
    expect(second).toEqual({ ok: true, value: { reference: 'TIL-2' } })
    const asOutsider = await page('outsider', 'TIL-2')
    if (!asOutsider) throw new Error('the affected teacher sees the follow up')
    expect(asOutsider.links).toEqual([])
    expect(asOutsider.events.some((e) => e.kind === 'link_added')).toBe(false)
    expect(JSON.stringify(asOutsider)).not.toContain('AVV-1')
    expect(await page('outsider', 'AVV-1')).toBeUndefined()
  })

  it('still makes a follow up from a closed deviation (AC-9)', async () => {
    const leaderPage = await page('leader', 'AVV-1')
    if (!leaderPage) throw new Error('the leader reads the deviation')
    const closed = await runSchoolAction(deps('leader'), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId: deviationId,
        seenEventId: leaderPage.seenEventId,
        expectedVersion: leaderPage.version,
        to: 'closed',
        reason: 'Ingen videre behandling, tiltak er laget.',
      },
      handler: moveCaseAction,
    })
    expect(closed).toMatchObject({ ok: true, value: { stage: 'closed' } })
    expect((await page('leader', 'AVV-1'))?.canSpawn).toBe(true)
    expect(await create('leader', { sourceCaseId: deviationId })).toEqual({
      ok: true,
      value: { reference: 'TIL-3' },
    })
    const reread = await page('leader', 'AVV-1')
    expect(reread?.links.map((l) => l.reference)).toEqual([
      'TIL-1',
      'TIL-2',
      'TIL-3',
    ])
  })
})
