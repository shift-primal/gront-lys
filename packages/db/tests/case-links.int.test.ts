import { linkCases } from '@gront-lys/core/cases'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { listCaseLinks, writeCaseLink } from '../src/case-links.ts'
import { loadAccessFacts } from '../src/cases.ts'
import { withSchool } from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

// Spec 0019, AC-9 and AC-11: `writeCaseLink` and `listCaseLinks` on the app role. A link and its
// two events are written only between cases the writer sees, never bump a version, and a link
// is listed, by kind and direction, only to who sees both ends.
describe.skipIf(!testEnv)('writeCaseLink and listCaseLinks', () => {
  let dbs: TestDbs
  let fx: Fixture
  let a: { id: string; slug: string }
  const users: Record<string, string> = {}
  const members: Record<string, string> = {}
  const cases: Record<string, string> = {}
  let number = 0

  function id(record: Record<string, string>, name: string): string {
    const value = record[name]
    if (!value) throw new Error(`no ${name}`)
    return value
  }

  async function newCase(input: {
    type?: 'deviation' | 'follow_up'
    owner: string
    reporter: string
    audience?: string
  }): Promise<string> {
    const type = input.type ?? 'deviation'
    number += 1
    const { rows } = await dbs.owner.query<{ id: string }>(
      `insert into case_file (school_id, type, number, title, stage, step, owner_member_id,
         audience, due_on)
       values ($1, $2, $3, $4, 'new', $5, $6, $7, $8) returning id`,
      [
        a.id,
        type,
        number,
        `Sak ${number}`,
        type === 'deviation' ? 'reported' : 'open',
        input.owner,
        input.audience ?? 'standard',
        type === 'follow_up' ? '2099-12-01' : null,
      ],
    )
    const caseId = rows[0]?.id
    if (!caseId) throw new Error('no case')
    await dbs.owner.query(
      `insert into case_person (school_id, case_id, member_id, role)
       values ($1, $2, $3, 'reporter')`,
      [a.id, caseId, input.reporter],
    )
    return caseId
  }

  function as<T>(name: string, fn: Parameters<typeof withSchool<T>>[2]) {
    return withSchool(dbs.app.db, { userId: id(users, name), slug: a.slug }, fn)
  }

  const ctx = (name: string) => ({
    now: new Date(),
    actor: { kind: 'member' as const, memberId: id(members, name) },
  })

  function linkOf(from: string, to: string, kind: 'created_from' | 'related') {
    const made = linkCases(
      { fromCaseId: from, toCaseId: to, kind },
      ctx('leader'),
    )
    if (!made.ok) throw new Error(made.error)
    return made.value
  }

  async function versions(): Promise<Record<string, number>> {
    const { rows } = await dbs.owner.query<{ id: string; version: number }>(
      'select id, version from case_file where school_id = $1',
      [a.id],
    )
    return Object.fromEntries(rows.map((r) => [r.id, r.version]))
  }

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    a = await fx.school()
    for (const [name, role] of [
      ['leader', 'faglig_leder'],
      ['teacher', 'teacher'],
    ] as const) {
      users[name] = await fx.user()
      members[name] = await fx.member({
        schoolId: a.id,
        userId: users[name],
        role,
      })
    }
    const leader = id(members, 'leader')
    const teacher = id(members, 'teacher')
    // The teacher reported the deviation; the follow up and the restricted case are not theirs.
    cases.deviation = await newCase({ owner: leader, reporter: teacher })
    cases.followUp = await newCase({
      type: 'follow_up',
      owner: leader,
      reporter: leader,
    })
    cases.second = await newCase({
      type: 'follow_up',
      owner: teacher,
      reporter: leader,
    })
    cases.hidden = await newCase({
      owner: leader,
      reporter: leader,
      audience: 'restricted',
    })
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  it('writes the link and link_added on both cases, bumping neither version (AC-9)', async () => {
    const deviation = id(cases, 'deviation')
    const followUp = id(cases, 'followUp')
    const before = await versions()
    const written = await as('leader', async (tx) => {
      const first = await writeCaseLink(
        tx,
        linkOf(followUp, deviation, 'created_from'),
      )
      const second = await writeCaseLink(
        tx,
        linkOf(id(cases, 'second'), deviation, 'created_from'),
      )
      return [first, second]
    })
    expect(written).toEqual({
      ok: true,
      value: [
        { ok: true, value: undefined },
        { ok: true, value: undefined },
      ],
    })
    expect(await versions()).toEqual(before)
    const { rows } = await dbs.owner.query(
      `select case_id, body from case_event
       where school_id = $1 and kind = 'link_added' and case_id in ($2, $3)
       order by case_id = $2 desc, created_at, id`,
      [a.id, followUp, deviation],
    )
    expect(rows).toEqual([
      {
        case_id: followUp,
        body: { caseId: deviation, kind: 'created_from' },
      },
      {
        case_id: deviation,
        body: { caseId: followUp, kind: 'created_from' },
      },
      {
        case_id: deviation,
        body: { caseId: id(cases, 'second'), kind: 'created_from' },
      },
    ])
  })

  it('refuses a hidden end as not_found and writes nothing (AC-9)', async () => {
    const before = await dbs.owner.query(
      `select count(*)::int as n from case_event where school_id = $1`,
      [a.id],
    )
    const answer = await as('teacher', (tx) =>
      writeCaseLink(
        tx,
        linkOf(id(cases, 'deviation'), id(cases, 'hidden'), 'related'),
      ),
    )
    expect(answer).toEqual({
      ok: true,
      value: { ok: false, error: 'not_found' },
    })
    const after = await dbs.owner.query(
      `select count(*)::int as n from case_event where school_id = $1`,
      [a.id],
    )
    expect(after.rows).toEqual(before.rows)
    const { rows } = await dbs.owner.query(
      'select count(*)::int as n from case_link where to_case_id = $1',
      [id(cases, 'hidden')],
    )
    expect(rows).toEqual([{ n: 0 }])
  })

  it('lists each link with the other case, by kind and direction (AC-11)', async () => {
    const deviation = id(cases, 'deviation')
    const followUp = id(cases, 'followUp')
    const second = id(cases, 'second')
    const listed = await as('leader', async (tx) => ({
      fromDeviation: await listCaseLinks(tx, { caseId: deviation }),
      incoming: await listCaseLinks(tx, {
        caseId: deviation,
        direction: 'incoming',
      }),
      outgoing: await listCaseLinks(tx, {
        caseId: deviation,
        direction: 'outgoing',
      }),
      related: await listCaseLinks(tx, { caseId: deviation, kind: 'related' }),
      fromFollowUp: await listCaseLinks(tx, { caseId: followUp }),
    }))
    if (!listed.ok) throw new Error('refused')
    const { fromDeviation, incoming, outgoing, related, fromFollowUp } =
      listed.value
    expect(fromDeviation.map((l) => l.caseId)).toEqual([followUp, second])
    expect(fromDeviation[0]).toMatchObject({
      kind: 'created_from',
      direction: 'incoming',
      type: 'follow_up',
      title: 'Sak 2',
      step: 'open',
      stage: 'new',
    })
    expect(fromDeviation[0]?.reference).toMatch(/^TIL-\d+$/)
    expect(incoming).toEqual(fromDeviation)
    expect(outgoing).toEqual([])
    expect(related).toEqual([])
    expect(fromFollowUp).toEqual([
      expect.objectContaining({
        caseId: deviation,
        direction: 'outgoing',
        type: 'deviation',
        step: 'reported',
      }),
    ])
  })

  it('shows a viewer who sees only one end no link, and drops it from their facts (AC-9, AC-11)', async () => {
    const deviation = id(cases, 'deviation')
    const seen = await as('teacher', async (tx) => ({
      links: await listCaseLinks(tx, { caseId: deviation }),
      facts: await loadAccessFacts(tx, { caseId: deviation }),
    }))
    // The teacher reported the deviation and owns the second follow up, not the first.
    expect(seen).toMatchObject({
      ok: true,
      value: {
        links: [expect.objectContaining({ caseId: id(cases, 'second') })],
        facts: { linkedCaseIds: [id(cases, 'second')] },
      },
    })
  })
})
