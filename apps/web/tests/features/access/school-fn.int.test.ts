import { randomUUID } from 'node:crypto'
import { listAuditEntries } from '@gront-lys/db'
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
import { signedInAs } from '../../support/signed-in'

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
      resolveSession: async () => signedInAs(userId),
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

  it('answers two_factor_setup_required to a faglig leder without two factor, before the permission check (spec 0014, AC-4)', async () => {
    const own = await fx.school()
    const userId = await fx.user()
    const member = await fx.member({
      schoolId: own.id,
      userId,
      role: 'faglig_leder',
      twoFactor: false,
    })
    const { d, lines } = deps(userId)
    let ran = false
    const result = await runSchoolAction(d, {
      action: 'member.invite',
      data: { slug: own.slug },
      handler: async () => {
        ran = true
        return { ok: true as const }
      },
    })
    expect(result).toEqual({ ok: false, error: 'two_factor_setup_required' })
    expect(ran).toBe(false)
    expect(lines[0]).toMatchObject({
      answer: 'two_factor_setup_required',
      memberId: member,
    })
  })

  it('holds a teacher here whose account leads another school without two factor, and lets a plain teacher through (spec 0014, AC-4)', async () => {
    const userId = await fx.user()
    await fx.member({ schoolId: school.id, userId })
    const other = await fx.school('suspended')
    await fx.member({
      schoolId: other.id,
      userId,
      role: 'faglig_leder',
      twoFactor: false,
    })
    const held = await runSchoolAction(deps(userId).d, {
      action: 'case.read',
      data: { slug: school.slug },
      handler: async () => ({ ok: true as const }),
    })
    expect(held).toEqual({ ok: false, error: 'two_factor_setup_required' })

    const plain = await runSchoolAction(deps(teacherUser).d, {
      action: 'case.read',
      data: { slug: school.slug },
      handler: async () => ({ ok: true as const }),
    })
    expect(plain).toEqual({ ok: true })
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

  // Spec 0016, AC-5 and AC-6: the school log's reads, once per session, never on a refusal.
  describe('recording a read', () => {
    const reads = async (sessionId: string) => {
      const { rows } = await dbs.owner.query<{
        kind: string
        actor: string
        subject: string | null
      }>(
        `select kind, actor_member_id as actor, subject_member_id as subject
         from audit_event where session_id = $1 order by created_at`,
        [sessionId],
      )
      return rows
    }

    function as(userId: string, sessionId: string) {
      return {
        db: dbs.app.db,
        resolveSession: async () => signedInAs(userId, sessionId),
        logger: { warn: () => {} },
      } satisfies SchoolDeps
    }

    it('records once per session, also for a teacher who cannot read the log', async () => {
      const session = randomUUID()
      const open = () =>
        runSchoolAction(as(teacherUser, session), {
          action: 'school.open',
          data: { slug: school.slug },
          audit: 'school_opened',
          handler: async () => ({ ok: true as const }),
        })
      expect(await open()).toEqual({ ok: true })
      await Promise.all([open(), open()])
      expect(await reads(session)).toEqual([
        { kind: 'school_opened', actor: teacher, subject: null },
      ])
      const next = randomUUID()
      await runSchoolAction(as(teacherUser, next), {
        action: 'school.open',
        data: { slug: school.slug },
        audit: 'school_opened',
        handler: async () => ({ ok: true as const }),
      })
      expect(await reads(next)).toHaveLength(1)
    })

    it('records nothing for a refusal, a refused handler or an owed two factor setup', async () => {
      const session = randomUUID()
      await runSchoolAction(as(teacherUser, session), {
        action: 'auditLog.read',
        data: { slug: school.slug },
        audit: 'audit_log_viewed',
        handler: async () => ({ ok: true as const }),
      })
      await runSchoolAction(as(teacherUser, session), {
        action: 'school.open',
        data: { slug: school.slug },
        audit: 'school_opened',
        handler: async () => ({ ok: false, error: 'not_found' }) as const,
      })
      expect(await reads(session)).toEqual([])

      const pending = await fx.school()
      const pendingUser = await fx.user()
      await fx.member({
        schoolId: pending.id,
        userId: pendingUser,
        role: 'faglig_leder',
        twoFactor: false,
      })
      const held = await runSchoolAction(as(pendingUser, session), {
        action: 'school.open',
        data: { slug: pending.slug },
        audit: 'school_opened',
        handler: async () => ({ ok: true as const }),
      })
      expect(held).toEqual({ ok: false, error: 'two_factor_setup_required' })
      expect(await reads(session)).toEqual([])
    })

    it('records nothing in a closed school, which opens read only', async () => {
      const closed = await fx.school('closed')
      const lastLeader = await fx.user()
      await fx.member({
        schoolId: closed.id,
        userId: lastLeader,
        role: 'faglig_leder',
      })
      const session = randomUUID()
      const result = await runSchoolAction(as(lastLeader, session), {
        action: 'school.open',
        data: { slug: closed.slug },
        audit: 'school_opened',
        handler: async ({ scope }) => ({
          ok: true as const,
          access: scope.access,
        }),
      })
      expect(result).toEqual({ ok: true, access: 'read_only' })
      expect(await reads(session)).toEqual([])
    })

    it("records another member's card with its subject, never your own", async () => {
      const session = randomUUID()
      const leader = (
        await dbs.owner.query<{ id: string }>(
          'select id from member where user_id = $1 and school_id = $2',
          [leaderUser, school.id],
        )
      ).rows[0]?.id
      const read = (targetId: string | undefined) =>
        runSchoolAction(as(leaderUser, session), {
          action: 'teacher.viewCard',
          data: { slug: school.slug },
          targetId,
          audit: 'teacher_card_viewed',
          handler: async () => ({ ok: true as const }),
        })
      await read(teacher)
      await read(teacher)
      await read(leader)
      expect(await reads(session)).toEqual([
        { kind: 'teacher_card_viewed', actor: leader, subject: teacher },
      ])
    })

    it('answers a card that is no member of the school with the body, recording nothing', async () => {
      const session = randomUUID()
      const elsewhere = await fx.member({ schoolId: (await fx.school()).id })
      for (const targetId of [randomUUID(), elsewhere]) {
        expect(
          await runSchoolAction(as(leaderUser, session), {
            action: 'teacher.viewCard',
            data: { slug: school.slug },
            targetId,
            audit: 'teacher_card_viewed',
            handler: async () => ({ ok: false as const, error: 'not_found' }),
          }),
        ).toEqual({ ok: false, error: 'not_found' })
      }
      expect(await reads(session)).toEqual([])
    })

    it('lets the body see its own record, and takes it back with the body writes on a refusal', async () => {
      const session = randomUUID()
      const seen = await runSchoolAction(as(leaderUser, session), {
        action: 'auditLog.read',
        data: { slug: school.slug },
        audit: 'audit_log_viewed',
        handler: async ({ tx, scope }) => {
          const page = await listAuditEntries(tx, {
            schoolId: scope.schoolId,
            sources: ['a'],
            limit: 50,
          })
          return {
            ok: true as const,
            value: page.entries.filter((e) => e.kind === 'audit_log_viewed')
              .length,
          }
        },
      })
      expect(seen).toEqual({ ok: true, value: 1 })

      const refused = randomUUID()
      await runSchoolAction(as(leaderUser, refused), {
        action: 'auditLog.read',
        data: { slug: school.slug },
        audit: 'audit_log_viewed',
        handler: async () => ({ ok: false as const, error: 'stale' }),
      })
      expect(await reads(refused)).toEqual([])
    })
  })
})
