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

// Spec 0004, AC-1, AC-2, AC-5: the wrapper opens the school, runs `can`, then the handler, and
// logs each refusal by ids only.
describe.skipIf(!testEnv)('runSchoolAction on the app role', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let leaderUser: string
  let teacherUser: string
  let teacher: string

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    leaderUser = await fx.user()
    await fx.member({
      schoolId: school.id,
      userId: leaderUser,
      role: 'faglig_leder',
    })
    teacherUser = await fx.user()
    teacher = await fx.member({ schoolId: school.id, userId: teacherUser })
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function deps(userId: string | undefined) {
    const lines: Record<string, unknown>[] = []
    const d: SchoolDeps = {
      db: dbs.app.db,
      resolveUserId: async () => userId,
      logger: { warn: (fields) => lines.push(fields) },
    }
    return { d, lines }
  }

  it('runs the handler when the role may, inside the school', async () => {
    const { d, lines } = deps(leaderUser)
    const result = await runSchoolAction(d, {
      action: 'member.invite',
      data: { slug: school.slug },
      handler: async ({ scope, actor }) => ({
        school: scope.schoolId,
        role: actor.role,
      }),
    })
    expect(result).toEqual({ school: school.id, role: 'faglig_leder' })
    expect(lines).toEqual([])
  })

  it('refuses a role the matrix leaves out, never runs the handler, and logs ids only', async () => {
    const { d, lines } = deps(teacherUser)
    let ran = false
    const target = randomUUID()
    const result = await runSchoolAction(d, {
      action: 'member.invite',
      data: { slug: school.slug },
      targetId: target,
      handler: async () => {
        ran = true
      },
    })
    expect(result).toEqual({ ok: false, error: 'forbidden' })
    expect(ran).toBe(false)
    expect(lines).toEqual([
      {
        event: 'permission_denied',
        action: 'member.invite',
        schoolId: school.id,
        memberId: teacher,
        targetId: target,
        answer: 'forbidden',
      },
    ])
  })

  it('lets a teacher view their own card', async () => {
    const { d } = deps(teacherUser)
    const result = await runSchoolAction(d, {
      action: 'teacher.viewCard',
      data: { slug: school.slug },
      targetId: teacher,
      handler: async () => 'card',
    })
    expect(result).toBe('card')
  })

  it('answers not_found without a user (no log line) or for a school the account is not in (logged)', async () => {
    const none = deps(undefined)
    expect(
      await runSchoolAction(none.d, {
        action: 'case.list',
        data: { slug: school.slug },
        handler: async () => 'list',
      }),
    ).toEqual({ ok: false, error: 'not_found' })
    expect(none.lines).toHaveLength(0)

    const stranger = deps(await fx.user())
    expect(
      await runSchoolAction(stranger.d, {
        action: 'case.list',
        data: { slug: school.slug },
        handler: async () => 'list',
      }),
    ).toEqual({ ok: false, error: 'not_found' })
    expect(stranger.lines[0]).toMatchObject({
      answer: 'not_found',
      schoolId: undefined,
    })
  })

  it('logs a refusal the handler returns, such as a hidden case', async () => {
    const { d, lines } = deps(teacherUser)
    const result = await runSchoolAction(d, {
      action: 'case.read',
      data: { slug: school.slug },
      handler: async () => ({ ok: false, error: 'not_found' }) as const,
    })
    expect(result).toEqual({ ok: false, error: 'not_found' })
    expect(lines[0]).toMatchObject({ answer: 'not_found', memberId: teacher })
  })
})
