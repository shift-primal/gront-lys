import { caseListPageSize } from '@gront-lys/core/cases'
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
  type DeviationListData,
  listDeviationsAction,
} from '../../../src/features/cases/list-actions.ts'
import { filtersOf } from '../../../src/features/cases/list-words.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0018, AC-13 to AC-16: the deviation list's server function body on the app role.
describe.skipIf(!testEnv)('the deviation list on the app role', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let empty: { id: string; slug: string }
  const users: Record<string, string> = {}
  const members: Record<string, string> = {}
  let number = 0

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    empty = await fx.school()
    for (const [name, role] of Object.entries({
      leader: 'faglig_leder',
      reporter: 'teacher',
      affected: 'teacher',
      office: 'office',
    })) {
      users[name] = await fx.user()
      members[name] = await fx.member({
        schoolId: school.id,
        userId: users[name],
        role,
      })
    }
    users.emptyTeacher = await fx.user()
    await fx.member({ schoolId: empty.id, userId: users.emptyTeacher })
    members.gone = await fx.member({ schoolId: school.id, anonymised: true })
    // The teacher reports one, the affected teacher is on it; an anonymised member reported
    // one; then enough of the leader's own for a second page.
    await seed({ reporter: 'reporter', affected: 'affected', classCode: 'B' })
    await seed({ reporter: 'gone' })
    for (let i = 0; i < caseListPageSize + 2; i += 1) {
      await seed({ reporter: 'leader', severity: 'low' })
    }
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  async function seed(input: {
    reporter: string
    affected?: string
    classCode?: string
    severity?: string
  }) {
    number += 1
    const { rows } = await dbs.owner.query<{ id: string }>(
      `insert into case_file (school_id, type, number, title, stage, step, severity,
         owner_member_id, class_code, audience, category, created_at)
       values ($1, 'deviation', $2, $3, 'new', 'reported', $4, $5, $6, 'standard',
         'near_miss', now() - interval '3 days')
       returning id`,
      [
        school.id,
        number,
        `Sak ${number}`,
        input.severity ?? null,
        members.leader,
        input.classCode ?? null,
      ],
    )
    const person = (name: string, role: string) =>
      dbs.owner.query(
        'insert into case_person (school_id, case_id, member_id, role) values ($1, $2, $3, $4)',
        [school.id, rows[0]?.id, members[name], role],
      )
    await person(input.reporter, 'reporter')
    if (input.affected) await person(input.affected, 'affected')
  }

  function deps(userId: string | undefined): SchoolDeps {
    return {
      db: dbs.app.db,
      resolveSession: async () => signedInAs(userId),
      logger: { warn: () => {} },
    }
  }

  async function list(
    name: string,
    raw: Record<string, unknown> = {},
    options: { after?: number; slug?: string } = {},
  ) {
    const data: DeviationListData = {
      slug: options.slug ?? school.slug,
      ...filtersOf(raw),
      after: options.after,
    }
    const answer = await runSchoolAction(deps(users[name]), {
      action: 'case.list',
      data,
      handler: listDeviationsAction,
    })
    if (!answer.ok) throw new Error(`refused: ${answer.error}`)
    return answer.value
  }

  it('pages 50 at a time, newest first, and "Vis flere" returns each row once (AC-13)', async () => {
    const first = await list('leader')
    expect(first.rows).toHaveLength(caseListPageSize)
    expect(first.rows[0]?.reference).toBe(`AVV-${number}`)
    expect(first.next).toBe(number - caseListPageSize + 1)
    const second = await list('leader', {}, { after: first.next })
    expect(second.next).toBeUndefined()
    const references = [...first.rows, ...second.rows].map((r) => r.reference)
    expect(references).toHaveLength(number)
    expect(new Set(references).size).toBe(number)
    expect(references.at(-1)).toBe('AVV-1')
  })

  it('shows the leader who reported, and "Navn fjernet" for an anonymised reporter (AC-13)', async () => {
    const { rows } = await list('leader', { severity: '_none' })
    expect(rows.map((r) => [r.reference, r.reporter])).toEqual([
      ['AVV-2', { name: undefined }],
      ['AVV-1', { name: 'Test Testesen' }],
    ])
    expect(rows[1]).toMatchObject({
      classLabel: 'Klasse B',
      category: 'near_miss',
      ownerName: 'Test Testesen',
      ageDays: 3,
      stage: 'new',
      step: 'reported',
    })
  })

  it('never tells an affected teacher who reported, nor sends a member id (AC-13, AC-16)', async () => {
    const { rows } = await list('affected')
    expect(rows).toHaveLength(1)
    expect(rows[0]?.reporter).toBeUndefined()
    expect(JSON.stringify(rows)).not.toContain(members.reporter)
    expect(JSON.stringify(rows)).not.toContain(members.leader)
  })

  it('tells the reporter their own name, and shows office nothing of others (AC-13, AC-15)', async () => {
    const { rows } = await list('reporter')
    expect(rows.map((r) => r.reporter)).toEqual([{ name: 'Test Testesen' }])
    const office = await list('office')
    expect(office.rows).toEqual([])
    // Office sees no deviation at all, so the page says none are reported, never a count.
    expect(office.anyVisible).toBe(false)
  })

  it('falls back to every class on a code that is no licence class, and to the defaults on junk (AC-14)', async () => {
    const answer = await list('leader', { class: 'ZZ9' })
    expect(answer.filters.classCode).toBeUndefined()
    expect(answer.rows).toHaveLength(caseListPageSize)
    const junk = await list('leader', {
      status: 'everything',
      severity: ['huge'],
      category: 'nope',
    })
    expect(junk.filters).toEqual({
      status: 'open',
      severity: [],
      classCode: undefined,
      category: undefined,
    })
  })

  it('tells "none match the filter" from "none reported yet" (AC-14)', async () => {
    const filtered = await list('leader', { class: '_none', severity: 'high' })
    expect(filtered.rows).toEqual([])
    expect(filtered.anyVisible).toBe(true)
    const none = await list('emptyTeacher', {}, { slug: empty.slug })
    expect(none.rows).toEqual([])
    expect(none.anyVisible).toBe(false)
  })

  it('refuses a stranger to the school as not found', async () => {
    const answer = await runSchoolAction(deps(users.emptyTeacher), {
      action: 'case.list',
      data: { slug: school.slug, ...filtersOf({}) },
      handler: listDeviationsAction,
    })
    expect(answer).toMatchObject({ ok: false, error: 'not_found' })
  })
})
