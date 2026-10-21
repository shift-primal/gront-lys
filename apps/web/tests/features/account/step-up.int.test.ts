import { randomUUID } from 'node:crypto'
import { throttleKeyPrefixes } from '@gront-lys/core/auth'
import { symmetricEncrypt, verifyPassword } from 'better-auth/crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from '../../../../../packages/db/tests/support/test-db.ts'
import { runAccountAction } from '../../../src/features/access/account-fn.ts'
import {
  type PlatformHandlerContext,
  runPlatformAction,
} from '../../../src/features/access/platform-fn.ts'
import { runSchoolAction } from '../../../src/features/access/school-fn.ts'
import {
  confirmStepUpAction,
  type StepUpAnswer,
  type StepUpDeps,
} from '../../../src/features/account/step-up-action.ts'
import { resetLeaderTwoFactorAction } from '../../../src/features/admin/actions.ts'
import { stepUpThrottleKey } from '../../../src/features/auth/throttle-keys.ts'
import {
  changeMemberRoleAction,
  listPeopleAction,
  resetMemberTwoFactorAction,
} from '../../../src/features/people/actions.ts'
import { totpCode, wrongCode } from '../../support/totp.ts'

const secret = 'test-secret-that-is-at-least-32-characters'
const minute = 60_000

// Spec 0014, milestone 2: step up in the wrappers and `confirmStepUp` (AC-7, AC-8), the leader's
// reset of a member's two factor (AC-11) and support's reset of a leader's (AC-12), on the real
// roles.
describe.skipIf(!testEnv)(
  'step up and the two factor resets (spec 0014)',
  () => {
    let dbs: TestDbs
    let fx: Fixture
    const now = new Date()
    const throttleKey = stepUpThrottleKey(secret)
    const keys: string[] = []

    beforeAll(() => {
      dbs = connectTestDbs()
      fx = createFixture(dbs.owner)
    })

    afterAll(async () => {
      await dbs?.owner.query('delete from rate_limit where key = any ($1)', [
        keys,
      ])
      await dbs?.owner.query(
        `delete from graphile_worker._private_jobs j
         using graphile_worker._private_tasks t
         where t.id = j.task_id and t.identifier = 'send_email'
           and j.payload->>'template' = 'two_factor_reset'
           and j.payload->>'to' like 'test-%'`,
      )
      await fx?.cleanup()
      await dbs?.end()
    })

    // An account that signs in with a password and, unless `twoFactor` is false, has two factor
    // on with a known app key and recovery codes, stored encrypted as the plugin stores them.
    async function account(options: { twoFactor?: boolean } = {}) {
      const made = await fx.account()
      const key = `key-${randomUUID()}`
      const codes = ['aaaaa-11111', 'bbbbb-22222']
      if (options.twoFactor ?? true) {
        await dbs.owner.query(
          `insert into two_factor (user_id, secret, backup_codes, verified)
         values ($1, $2, $3, true)`,
          [
            made.id,
            await symmetricEncrypt({ key: secret, data: key }),
            await symmetricEncrypt({
              key: secret,
              data: JSON.stringify(codes),
            }),
          ],
        )
        await dbs.owner.query(
          'update "user" set two_factor_enabled = true where id = $1',
          [made.id],
        )
      }
      return { ...made, code: () => totpCode(Buffer.from(key)), codes }
    }

    // A live session of the account, last confirmed at `confirmedAt` (or never).
    // A change of email someone started and has not finished; a reset ends it too.
    async function pendingEmailChange(userId: string) {
      await dbs.owner.query(
        `insert into email_change (user_id, new_email, step, token_hash, expires_at)
       values ($1, $2, 'confirm_new', $3, now() + interval '1 hour')`,
        [userId, `ny-${randomUUID()}@example.no`, randomUUID()],
      )
    }

    async function session(
      userId: string,
      confirmedAt?: Date,
    ): Promise<string> {
      const { rows } = await dbs.owner.query<{ id: string }>(
        `insert into session (user_id, token, expires_at, confirmed_at)
       values ($1, $2, now() + interval '1 day', $3) returning id`,
        [userId, randomUUID(), confirmedAt ?? null],
      )
      const id = rows[0]?.id
      if (!id) throw new Error('no session')
      keys.push(throttleKey(id))
      return id
    }

    function stepUpDeps(): StepUpDeps {
      return {
        now,
        throttleKey,
        verifyPassword,
        secret,
        facts: { ipAddress: '203.0.113.9', userAgent: 'vitest' },
      }
    }

    function confirm(userId: string, sessionId: string, data: StepUpAnswer) {
      return runAccountAction(
        { db: dbs.app.db, resolveSession: async () => ({ userId, sessionId }) },
        {
          data,
          requiresTwoFactor: false,
          handler: (ctx) => confirmStepUpAction(ctx, stepUpDeps()),
        },
      )
    }

    async function events(userId: string): Promise<string[]> {
      const { rows } = await dbs.owner.query<{ kind: string }>(
        'select kind from account_event where user_id = $1 order by at, kind',
        [userId],
      )
      return rows.map((r) => r.kind)
    }

    async function confirmedAt(sessionId: string): Promise<Date | null> {
      const { rows } = await dbs.owner.query<{ confirmed_at: Date | null }>(
        'select confirmed_at from session where id = $1',
        [sessionId],
      )
      return rows[0]?.confirmed_at ?? null
    }

    // A school with its leader (two factor on) and a teacher with an account.
    async function schoolWithLeader(teacher: { twoFactor?: boolean } = {}) {
      const school = await fx.school()
      const leader = await account()
      const leaderMember = await fx.member({
        schoolId: school.id,
        userId: leader.id,
        role: 'faglig_leder',
      })
      const person = await account(teacher)
      const personMember = await fx.member({
        schoolId: school.id,
        userId: person.id,
      })
      return { school, leader, leaderMember, person, personMember }
    }

    function asLeader(
      userId: string,
      sessionId: string,
    ): Parameters<typeof runSchoolAction>[0] {
      return {
        db: dbs.app.db,
        resolveSession: async () => ({ userId, sessionId }),
        logger: { warn: () => {} },
        now: () => now,
      }
    }

    it('asks a session confirmed 11 minutes ago to step up, writes nothing, then runs after the code (AC-7, AC-8)', async () => {
      const { school, leader, personMember } = await schoolWithLeader()
      const stale = await session(
        leader.id,
        new Date(now.getTime() - 11 * minute),
      )
      const change = () =>
        runSchoolAction(asLeader(leader.id, stale), {
          action: 'member.changeRole',
          hideForbidden: true,
          stepUp: true,
          targetId: personMember,
          data: {
            slug: school.slug,
            memberId: personMember,
            to: 'office' as const,
          },
          handler: (ctx) => changeMemberRoleAction(ctx, now),
        })

      expect(await change()).toEqual({
        ok: false,
        error: 'step_up_required',
        twoFactor: true,
      })
      const { rows: before } = await dbs.owner.query<{ role: string }>(
        'select role from member where id = $1',
        [personMember],
      )
      expect(before[0]?.role).toBe('teacher')

      expect(await confirm(leader.id, stale, { code: leader.code() })).toEqual({
        ok: true,
        value: undefined,
      })
      expect((await confirmedAt(stale))?.getTime()).toBe(now.getTime())
      expect(await change()).toEqual({ ok: true, value: undefined })
      expect(await events(leader.id)).toEqual(['step_up_confirmed'])
    })

    it('asks for the password on an account without two factor, and never confirms a never confirmed session by itself', async () => {
      const user = await account({ twoFactor: false })
      const fresh = await session(user.id)
      const action = () =>
        runAccountAction(
          {
            db: dbs.app.db,
            resolveSession: async () => ({ userId: user.id, sessionId: fresh }),
            now: () => now,
          },
          {
            data: {},
            requiresTwoFactor: false,
            stepUp: true,
            handler: async () => ({ ok: true as const }),
          },
        )
      expect(await action()).toEqual({
        ok: false,
        error: 'step_up_required',
        twoFactor: false,
      })
      expect(await confirm(user.id, fresh, { code: '123456' })).toEqual({
        ok: false,
        error: 'wrong_kind',
      })
      expect(await confirm(user.id, fresh, { password: 'feil' })).toEqual({
        ok: false,
        error: 'wrong_password',
      })
      expect(
        await confirm(user.id, fresh, { password: user.password }),
      ).toEqual({ ok: true, value: undefined })
      expect(await action()).toEqual({ ok: true })
      expect(await events(user.id)).toEqual([
        'step_up_failed',
        'step_up_confirmed',
      ])
    })

    it('refuses the sixth answer in 15 minutes, right or not, and never touches the sign in lockout (AC-7)', async () => {
      const user = await account()
      const id = await session(user.id)
      for (let i = 0; i < 5; i++) {
        expect(
          await confirm(user.id, id, { code: wrongCode(user.code()) }),
        ).toEqual({ ok: false, error: 'wrong_code' })
      }
      expect(await confirm(user.id, id, { code: user.code() })).toEqual({
        ok: false,
        error: 'throttled',
      })
      expect(await confirmedAt(id)).toBeNull()
      const { rows } = await dbs.owner.query<{
        failed_verification_count: number
        locked_until: Date | null
      }>(
        'select failed_verification_count, locked_until from two_factor where user_id = $1',
        [user.id],
      )
      expect(rows[0]).toEqual({
        failed_verification_count: 0,
        locked_until: null,
      })
      // Another session of the same account has its own count.
      const other = await session(user.id)
      expect(
        await confirm(user.id, other, { code: user.code() }),
      ).toMatchObject({
        ok: true,
      })
      expect(throttleKey(id).startsWith(throttleKeyPrefixes.step_up)).toBe(true)
    })

    it('takes an unused recovery code once and records it (AC-2, AC-7)', async () => {
      const user = await account()
      const id = await session(user.id)
      const [first] = user.codes
      if (!first) throw new Error('no code')
      expect(await confirm(user.id, id, { code: first })).toMatchObject({
        ok: true,
      })
      expect(await confirm(user.id, id, { code: first })).toEqual({
        ok: false,
        error: 'wrong_code',
      })
      expect(await events(user.id)).toEqual([
        'backup_code_used',
        'step_up_confirmed',
        'step_up_failed',
      ])
    })

    it('takes one recovery code once when two sessions send it at the same moment (AC-2, AC-7)', async () => {
      const user = await account()
      const [first] = user.codes
      if (!first) throw new Error('no code')
      const sessions = await Promise.all([session(user.id), session(user.id)])
      const answers = await Promise.all(
        sessions.map((id) => confirm(user.id, id, { code: first })),
      )
      expect(answers.filter((a) => a.ok)).toHaveLength(1)
      expect(answers.filter((a) => !a.ok)).toEqual([
        { ok: false, error: 'wrong_code' },
      ])
      expect(
        (await events(user.id)).filter((k) => k === 'backup_code_used'),
      ).toHaveLength(1)
    })

    it('resets a teacher’s two factor: off, sessions and remembered browsers gone, both events and the notice (AC-11, AC-13, AC-15)', async () => {
      const { school, leader, leaderMember, person, personMember } =
        await schoolWithLeader()
      const leaderSession = await session(leader.id, now)
      await session(person.id, now)
      await dbs.owner.query(
        `insert into verification (identifier, value, expires_at)
       values ('trust-device-' || gen_random_uuid(), $1, now() + interval '30 days')`,
        [person.id],
      )
      await pendingEmailChange(person.id)
      const listed = await runSchoolAction(asLeader(leader.id, leaderSession), {
        action: 'member.list',
        hideForbidden: true,
        data: { slug: school.slug, page: 1, showDeactivated: false },
        handler: (ctx) => listPeopleAction(ctx, now),
      })
      if (!listed.ok) throw new Error(listed.error)
      const row = listed.value.people.find((p) => p.id === personMember)
      expect(row?.twoFactorEnabled).toBe(true)
      expect(row?.actions).toContain('resetTwoFactor')

      const deliveryId = randomUUID()
      const reset = await runSchoolAction(asLeader(leader.id, leaderSession), {
        action: 'member.resetAccess',
        hideForbidden: true,
        stepUp: true,
        targetId: personMember,
        data: { slug: school.slug, memberId: personMember },
        handler: (ctx) =>
          resetMemberTwoFactorAction(ctx, {
            now,
            emailEnabled: true,
            newDeliveryId: () => deliveryId,
            facts: { ipAddress: '203.0.113.9', userAgent: 'vitest' },
          }),
      })
      expect(reset).toEqual({ ok: true, value: undefined })

      const { rows } = await dbs.owner.query(
        `select
         (select two_factor_enabled from "user" where id = $1) as flag,
         (select count(*)::int from two_factor where user_id = $1) as factors,
         (select count(*)::int from session where user_id = $1) as sessions,
         (select count(*)::int from verification where value = $1::text) as browsers,
         (select count(*)::int from email_change where user_id = $1) as email_changes,
         (select template from email_delivery where id = $2) as notice,
         (select kind from member_event where member_id = $3 order by created_at desc limit 1) as member_event,
         (select actor_member_id from member_event where member_id = $3 order by created_at desc limit 1) as actor`,
        [person.id, deliveryId, personMember],
      )
      expect(rows[0]).toEqual({
        flag: false,
        factors: 0,
        sessions: 0,
        browsers: 0,
        email_changes: 0,
        notice: 'two_factor_reset',
        member_event: 'two_factor_reset',
        actor: leaderMember,
      })
      expect(await events(person.id)).toEqual(['two_factor_reset'])

      // Again: it is off now.
      const again = await runSchoolAction(asLeader(leader.id, leaderSession), {
        action: 'member.resetAccess',
        hideForbidden: true,
        stepUp: true,
        targetId: personMember,
        data: { slug: school.slug, memberId: personMember },
        handler: (ctx) =>
          resetMemberTwoFactorAction(ctx, {
            now,
            emailEnabled: false,
            newDeliveryId: randomUUID,
            facts: {},
          }),
      })
      expect(again).toEqual({ ok: false, error: 'not_enabled' })
    })

    it('refuses a teacher who leads another school with account_protected, and the leader’s own row (AC-11)', async () => {
      const { school, leader, leaderMember, person, personMember } =
        await schoolWithLeader()
      const elsewhere = await fx.school()
      await fx.member({
        schoolId: elsewhere.id,
        userId: person.id,
        role: 'faglig_leder',
      })
      const id = await session(leader.id, now)
      const reset = (memberId: string) =>
        runSchoolAction(asLeader(leader.id, id), {
          action: 'member.resetAccess',
          hideForbidden: true,
          stepUp: true,
          targetId: memberId,
          data: { slug: school.slug, memberId },
          handler: (ctx) =>
            resetMemberTwoFactorAction(ctx, {
              now,
              emailEnabled: false,
              newDeliveryId: randomUUID,
              facts: {},
            }),
        })
      expect(await reset(personMember)).toEqual({
        ok: false,
        error: 'account_protected',
      })
      expect(await reset(leaderMember)).toEqual({
        ok: false,
        error: 'not_allowed',
      })
      const { rows } = await dbs.owner.query<{ on: boolean }>(
        'select two_factor_enabled as on from "user" where id = $1',
        [person.id],
      )
      expect(rows[0]?.on).toBe(true)
    })

    it('answers a teacher who tries the reset with not_found (AC-11)', async () => {
      const { school, person, personMember } = await schoolWithLeader()
      const id = await session(person.id, now)
      const reset = await runSchoolAction(asLeader(person.id, id), {
        action: 'member.resetAccess',
        hideForbidden: true,
        stepUp: true,
        targetId: personMember,
        data: { slug: school.slug, memberId: personMember },
        handler: (ctx) =>
          resetMemberTwoFactorAction(ctx, {
            now,
            emailEnabled: false,
            newDeliveryId: randomUUID,
            facts: {},
          }),
      })
      expect(reset).toEqual({ ok: false, error: 'not_found' })
    })

    describe('support resets a leader (AC-12)', () => {
      async function asAdmin(confirmed: Date | undefined) {
        const admin = await account()
        await fx.admin(admin.id)
        return { admin, sessionId: await session(admin.id, confirmed) }
      }

      function resetLeader(
        admin: { readonly userId: string; readonly sessionId: string },
        schoolId: string,
        sent: string[],
      ) {
        return runPlatformAction(
          {
            db: dbs.platform.db,
            resolveSession: async () => admin,
            logger: { warn: () => {} },
            now: () => now,
          },
          {
            action: 'leader.resetTwoFactor',
            stepUp: true,
            data: { schoolId },
            handler: (ctx: PlatformHandlerContext<{ schoolId: string }>) =>
              resetLeaderTwoFactorAction(ctx, {
                emailEnabled: true,
                newDeliveryId: randomUUID,
                facts: { ipAddress: '203.0.113.9', userAgent: 'vitest' },
                // Only once the reset committed: another connection already sees the password
                // gone (issue 164).
                sendReset: async (email) => {
                  const { rows } = await dbs.owner.query(
                    `select c.password from auth_credential c join "user" u on u.id = c.user_id where u.email = $1`,
                    [email],
                  )
                  sent.push(rows[0]?.password === null ? email : 'too early')
                },
              }),
          },
        )
      }

      it('steps up first, then turns two factor and the password off and sends the reset email to the leader', async () => {
        const { school, leader, leaderMember } = await schoolWithLeader()
        await session(leader.id, now)
        await pendingEmailChange(leader.id)
        const stale = await asAdmin(undefined)
        const sent: string[] = []
        expect(
          await resetLeader(
            { userId: stale.admin.id, sessionId: stale.sessionId },
            school.id,
            sent,
          ),
        ).toEqual({ ok: false, error: 'step_up_required', twoFactor: true })

        const fresh = await asAdmin(now)
        const done = await resetLeader(
          { userId: fresh.admin.id, sessionId: fresh.sessionId },
          school.id,
          sent,
        )
        expect(done).toEqual({ ok: true, value: undefined })
        expect(sent).toEqual([leader.email])
        const { rows } = await dbs.owner.query(
          `select
           (select two_factor_enabled from "user" where id = $1) as flag,
           (select count(*)::int from two_factor where user_id = $1) as factors,
           (select count(*)::int from session where user_id = $1) as sessions,
           (select password from auth_credential where user_id = $1) as password,
           (select count(*)::int from email_change where user_id = $1) as email_changes,
           (select kind from platform_event where member_id = $2 order by created_at desc limit 1) as platform_event`,
          [leader.id, leaderMember],
        )
        expect(rows[0]).toEqual({
          flag: false,
          factors: 0,
          sessions: 0,
          password: null,
          email_changes: 0,
          platform_event: 'two_factor_reset',
        })
        expect(await events(leader.id)).toEqual(['two_factor_reset'])
      })

      it('refuses a leader who is a system admin, and a school without an active leader', async () => {
        const { school, leader } = await schoolWithLeader()
        await fx.admin(leader.id)
        const fresh = await asAdmin(now)
        const as = { userId: fresh.admin.id, sessionId: fresh.sessionId }
        expect(await resetLeader(as, school.id, [])).toEqual({
          ok: false,
          error: 'is_admin',
        })
        const empty = await fx.school()
        expect(await resetLeader(as, empty.id, [])).toEqual({
          ok: false,
          error: 'no_leader',
        })
      })
    })
  },
)
