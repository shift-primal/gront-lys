import {
  addAuthorisationsForm,
  confirmAuthorisationForm,
} from '@gront-lys/core/people'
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
import { getTeacherCardAction } from '../../../src/features/teachers/actions.ts'
import {
  addAuthorisationsAction,
  confirmAuthorisationAction,
} from '../../../src/features/teachers/authorisation-actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0015 through the school handler: only the leader writes (AC-1), the card shows the rows
// with their state to the leader and the person (AC-2, AC-6), and a closed school answers
// `read_only`.
describe.skipIf(!testEnv)('the class authorisation actions', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let closed: { id: string; slug: string }
  let leaderUser: string
  let teacherUser: string
  let teacher: string
  let otherUser: string
  let officeUser: string
  let closedTeacher: string
  // 23:30 UTC on 15 October is 01:30 on 16 October in Oslo.
  const now = new Date('2026-10-15T23:30:00Z')
  const today = '2026-10-16'

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    closed = await fx.school('closed')
    leaderUser = await fx.user()
    await fx.member({
      schoolId: school.id,
      userId: leaderUser,
      role: 'faglig_leder',
    })
    await fx.member({
      schoolId: closed.id,
      userId: leaderUser,
      role: 'faglig_leder',
    })
    closedTeacher = await fx.member({ schoolId: closed.id })
    teacherUser = await fx.user()
    teacher = await fx.member({ schoolId: school.id, userId: teacherUser })
    otherUser = await fx.user()
    await fx.member({ schoolId: school.id, userId: otherUser })
    officeUser = await fx.user()
    await fx.member({
      schoolId: school.id,
      userId: officeUser,
      role: 'office',
    })
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  const deps = (userId: string): SchoolDeps => ({
    db: dbs.app.db,
    resolveSession: async () => signedInAs(userId),
    logger: { warn: () => {} },
  })

  const add = (
    userId: string,
    memberId: string,
    input: Omit<Parameters<typeof addAuthorisationsForm.parse>[0], 'memberId'>,
    slug = school.slug,
  ) =>
    runSchoolAction(deps(userId), {
      action: 'authorisation.confirm',
      hideForbidden: true,
      targetId: memberId,
      data: {
        slug,
        ...addAuthorisationsForm.parse({ memberId, ...(input as object) }),
      },
      handler: (ctx) => addAuthorisationsAction(ctx, now),
    })

  const confirm = (userId: string, id: string, version: number) =>
    runSchoolAction(deps(userId), {
      action: 'authorisation.confirm',
      hideForbidden: true,
      data: {
        slug: school.slug,
        ...confirmAuthorisationForm.parse({
          id,
          version,
          shown: 'teacher_document',
          checkedOn: today,
          validUntil: '2026-12-31',
          attested: true,
        }),
      },
      handler: (ctx) => confirmAuthorisationAction(ctx, now),
    })

  const open = (userId: string, memberId: string) =>
    runSchoolAction(deps(userId), {
      action: 'teacher.viewCard',
      hideForbidden: true,
      targetId: memberId,
      data: { slug: school.slug, memberId },
      handler: (ctx) => getTeacherCardAction(ctx, now),
    })

  it('lets only the leader add, and answers not found to everyone else', async () => {
    const later = { classes: [{ code: 'BE' }] }
    for (const user of [teacherUser, otherUser, officeUser]) {
      expect(await add(user, teacher, later)).toEqual({
        ok: false,
        error: 'not_found',
      })
    }
    expect((await add(leaderUser, teacher, later)).ok).toBe(true)
  })

  it('shows the states on the card to the leader and the person, the Oslo day deciding', async () => {
    const added = await add(leaderUser, teacher, {
      classes: [{ code: 'B', validUntil: today }],
      check: { shown: 'svv', checkedOn: today, attested: true },
    })
    expect(added.ok).toBe(true)
    for (const user of [leaderUser, teacherUser]) {
      const card = await open(user, teacher)
      if (!card.ok) throw new Error(card.error)
      const { current, history, addable } = card.value.authorisations
      expect(current.map((r) => [r.classCode, r.state])).toEqual([
        ['BE', 'waiting'],
        ['B', 'expiring'],
      ])
      expect(history).toEqual([])
      expect(current[1]?.latest).toMatchObject({
        validUntil: today,
        shown: 'svv',
        confirmedBy: 'Test Testesen',
      })
      expect(addable.map((c) => c.code)).not.toContain('B')
      expect(addable.map((c) => c.code)).not.toContain('B78')
      expect(card.value.editable.authorisations).toBe(user === leaderUser)
    }
    expect(await open(otherUser, teacher)).toEqual({
      ok: false,
      error: 'not_found',
    })
  })

  it('confirms a waiting row for the leader only, and answers stale on the old version', async () => {
    const card = await open(leaderUser, teacher)
    if (!card.ok) throw new Error(card.error)
    const waiting = card.value.authorisations.current.find(
      (r) => r.state === 'waiting',
    )
    if (!waiting) throw new Error('no waiting row')
    expect(await confirm(teacherUser, waiting.id, waiting.version)).toEqual({
      ok: false,
      error: 'not_found',
    })
    expect((await confirm(leaderUser, waiting.id, waiting.version)).ok).toBe(
      true,
    )
    expect(await confirm(leaderUser, waiting.id, waiting.version)).toEqual({
      ok: false,
      error: 'stale',
    })
  })

  it('answers read_only in a closed school', async () => {
    expect(
      await add(
        leaderUser,
        closedTeacher,
        { classes: [{ code: 'B' }] },
        closed.slug,
      ),
    ).toEqual({ ok: false, error: 'read_only' })
  })
})
