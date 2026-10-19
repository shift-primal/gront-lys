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
  reportDeviationAction,
} from '../../../src/features/cases/actions.ts'
import { addDeviationEntryAction } from '../../../src/features/cases/entry-actions.ts'
import { redactCaseEventAction } from '../../../src/features/cases/redact-action.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0024, AC-1 to AC-3 on the app role: "Fjern innhold" for the faglig leder only, and what
// every reader sees afterwards.
describe.skipIf(!testEnv)('redacting a case event', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let leaderUser: string
  let leader: string
  let reporterUser: string
  let reference: string

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    leaderUser = await fx.user()
    leader = await fx.member({
      schoolId: school.id,
      userId: leaderUser,
      role: 'faglig_leder',
    })
    reporterUser = await fx.user()
    await fx.member({ schoolId: school.id, userId: reporterUser })
    const answer = await runSchoolAction(deps(reporterUser), {
      action: 'case.create',
      data: {
        slug: school.slug,
        id: randomUUID(),
        category: 'near_miss',
        title: 'Nesten kollisjon',
        text: 'Eleven bremset for sent.',
      },
      handler: reportDeviationAction,
    })
    if (!answer.ok) throw new Error('the report goes through')
    reference = answer.value.reference
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function deps(userId: string): SchoolDeps {
    return {
      db: dbs.app.db,
      resolveSession: async () => signedInAs(userId),
      logger: { warn: () => {} },
    }
  }

  async function page(userId: string): Promise<CasePageData> {
    const read = await runSchoolAction(deps(userId), {
      action: 'case.read',
      data: { slug: school.slug, reference },
      handler: caseByReferenceAction,
    })
    if (!read.ok) throw new Error('the case opens')
    return read.value
  }

  function redactAs(userId: string, caseId: string, eventId: string) {
    return runSchoolAction(deps(userId), {
      action: 'case.update',
      data: { slug: school.slug, caseId, eventId, reason: 'Elevens navn' },
      handler: redactCaseEventAction,
    })
  }

  async function addFact(caseId: string): Promise<string> {
    const id = randomUUID()
    const added = await runSchoolAction(deps(leaderUser), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId,
        id,
        key: 'facts',
        content: { text: 'Ola Nordmann kjørte på rødt.' },
      },
      handler: addDeviationEntryAction,
    })
    if (!added.ok) throw new Error('the leader adds a fact')
    return id
  }

  it('offers "Fjern innhold" to the faglig leder only, on events that hold text (AC-2)', async () => {
    const asLeader = await page(leaderUser)
    expect(asLeader.canRedact).toBe(true)
    const created = asLeader.events.find((e) => e.kind === 'created')
    expect(created?.redactable).toBe(true)
    expect((await page(reporterUser)).canRedact).toBe(false)
  })

  it('refuses anyone but the faglig leder, and an event of no case they see (AC-1)', async () => {
    const { caseId } = await page(leaderUser)
    const fact = await addFact(caseId)
    expect(await redactAs(reporterUser, caseId, fact)).toEqual({
      ok: false,
      error: 'forbidden',
    })
    expect(await redactAs(leaderUser, caseId, randomUUID())).toEqual({
      ok: false,
      error: 'not_found',
    })
    const entry = (await page(leaderUser)).entrySections
      .find((s) => s.key === 'facts')
      ?.entries.find((e) => e.id === fact)
    expect(entry?.text).toBe('Ola Nordmann kjørte på rødt.')
  })

  it('removes the text and shows who, when and why, once (AC-1, AC-3)', async () => {
    const { caseId } = await page(leaderUser)
    const fact = await addFact(caseId)
    expect(await redactAs(leaderUser, caseId, fact)).toEqual({ ok: true })
    const after = await page(leaderUser)
    const entry = after.entrySections
      .find((s) => s.key === 'facts')
      ?.entries.find((e) => e.id === fact)
    expect(entry).toMatchObject({
      redacted: true,
      text: undefined,
      redaction: { byMemberId: leader, reason: 'Elevens navn' },
    })
    expect(entry?.redactable).toBeUndefined()
    expect(after.names[leader]).toBe('Test Testesen')
    const { rows } = await dbs.owner.query(
      'select body from case_event where id = $1',
      [fact],
    )
    expect(rows[0]?.body).toBeNull()
    expect(await redactAs(leaderUser, caseId, fact)).toEqual({
      ok: false,
      error: 'already_redacted',
    })
  })
})
