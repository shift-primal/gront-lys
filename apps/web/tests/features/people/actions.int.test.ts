import { randomUUID } from 'node:crypto'
import {
  type InviteMemberForm,
  inviteMemberForm,
} from '@gront-lys/core/tenancy'
import { inviteLink, inviteTokenHash, newInviteToken } from '@gront-lys/db'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from '../../../../../packages/db/tests/support/test-db.ts'
import type { InviteDeps } from '../../../src/features/access/invite-fn.ts'
import { runInviteAction } from '../../../src/features/access/invite-fn.ts'
import {
  runSchoolAction,
  type SchoolDeps,
} from '../../../src/features/access/school-fn.ts'
import { inviteThrottleKey } from '../../../src/features/auth/throttle-keys.ts'
import { acceptWithPasswordAction } from '../../../src/features/invite/actions.ts'
import {
  inviteMemberAction,
  listPeopleAction,
} from '../../../src/features/people/actions.ts'

// Spec 0010, milestone 1 on the app role: the people page, the invite by copied link, and the
// accept that records `invite_accepted` (AC-1 to AC-5, AC-8, AC-15).
describe.skipIf(!testEnv)('the people page actions', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let leaderUser: string
  let leader: string
  let teacherUser: string
  const baseURL = 'https://gront-lys.test'
  const now = new Date('2026-10-05T10:00:00Z')
  const throttleKey = inviteThrottleKey('a-test-secret-for-the-invite-throttle')
  const keys: string[] = []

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
    teacherUser = await fx.user()
    await fx.member({ schoolId: school.id, userId: teacherUser })
  })

  afterAll(async () => {
    if (keys.length > 0) {
      await dbs?.owner.query('delete from rate_limit where key = any ($1)', [
        keys,
      ])
    }
    await fx?.cleanup()
    await dbs?.end()
  })

  function deps(userId: string): SchoolDeps {
    return {
      db: dbs.app.db,
      resolveUserId: async () => userId,
      logger: { warn: () => {} },
    }
  }

  function list(
    userId: string,
    data: { page?: number; showDeactivated?: boolean; slug?: string } = {},
  ) {
    return runSchoolAction(deps(userId), {
      action: 'member.list',
      hideForbidden: true,
      data: {
        slug: data.slug ?? school.slug,
        page: data.page ?? 1,
        showDeactivated: data.showDeactivated ?? false,
      },
      handler: (ctx) => listPeopleAction(ctx, now),
    })
  }

  function invite(
    userId: string,
    form: Partial<InviteMemberForm> & { slug?: string } = {},
    token = newInviteToken(),
  ) {
    return runSchoolAction(deps(userId), {
      action: 'member.invite',
      hideForbidden: true,
      // Through the form schema, as the server validator runs it.
      data: {
        slug: form.slug ?? school.slug,
        ...inviteMemberForm.parse({
          givenName: form.givenName ?? 'Kari',
          familyName: form.familyName ?? 'Nordmann',
          email: form.email ?? `ny-${randomUUID().slice(0, 8)}@example.no`,
          role: form.role ?? 'teacher',
        }),
      },
      handler: (ctx) =>
        inviteMemberAction(ctx, { baseURL, now, newToken: () => token }),
    })
  }

  async function memberByEmail(email: string, schoolId = school.id) {
    const { rows } = await dbs.owner.query<{
      id: string
      user_id: string
      status: string
      role: string
      given_name: string
      invited_by_member_id: string | null
    }>(
      `select m.id, m.user_id, m.status, m.role, m.given_name, m.invited_by_member_id
       from member m join member_invite i on i.member_id = m.id
       where i.email = $1 and m.school_id = $2`,
      [email, schoolId],
    )
    const row = rows[0]
    if (row?.user_id) fx.adopt(row.user_id)
    return row
  }

  async function events(memberId: string) {
    const { rows } = await dbs.owner.query<{
      kind: string
      actor_member_id: string
      to_role: string | null
    }>(
      `select kind, actor_member_id, to_role from member_event
       where member_id = $1 order by created_at, id`,
      [memberId],
    )
    return rows
  }

  it('answers not found to anyone but the active faglig leder (AC-2)', async () => {
    expect(await list(teacherUser)).toEqual({ ok: false, error: 'not_found' })
    expect(await invite(teacherUser)).toEqual({
      ok: false,
      error: 'not_found',
    })
  })

  it('invites by copied link: account, member, hashed invite and member_invited (AC-4, AC-5)', async () => {
    const email = `kari-${randomUUID().slice(0, 8)}@example.no`
    const token = newInviteToken()
    const answer = await invite(
      leaderUser,
      { email: email.toUpperCase(), role: 'office' },
      token,
    )
    expect(answer).toEqual({
      ok: true,
      value: { link: inviteLink(baseURL, token) },
    })
    const row = await memberByEmail(email)
    expect(row).toMatchObject({
      status: 'invited',
      role: 'office',
      given_name: 'Kari',
      invited_by_member_id: leader,
    })
    const { rows: stored } = await dbs.owner.query(
      `select token_hash, expires_at, created_by_user_id, delivery_id from member_invite
       where member_id = $1`,
      [row?.id],
    )
    expect(stored).toEqual([
      {
        token_hash: inviteTokenHash(token),
        expires_at: new Date('2026-10-12T10:00:00Z'),
        created_by_user_id: leaderUser,
        delivery_id: null,
      },
    ])
    expect(await events(row?.id ?? '')).toEqual([
      { kind: 'member_invited', actor_member_id: leader, to_role: 'office' },
    ])
    const { rows: account } = await dbs.owner.query(
      'select name, email_verified from "user" where id = $1',
      [row?.user_id],
    )
    expect(account).toEqual([{ name: 'Kari Nordmann', email_verified: false }])
  })

  it('refuses an email already in the school, and points a deactivated one to reactivate (AC-3)', async () => {
    const { rows } = await dbs.owner.query<{ email: string }>(
      'select email from "user" where id = $1',
      [teacherUser],
    )
    expect(await invite(leaderUser, { email: rows[0]?.email })).toEqual({
      ok: false,
      error: 'already_member',
    })
    const leftUser = await fx.user()
    await fx.member({
      schoolId: school.id,
      userId: leftUser,
      status: 'deactivated',
    })
    const { rows: left } = await dbs.owner.query<{ email: string }>(
      'select email from "user" where id = $1',
      [leftUser],
    )
    expect(await invite(leaderUser, { email: left[0]?.email })).toEqual({
      ok: false,
      error: 'member_deactivated',
    })
  })

  it('links an existing account without renaming it, the same one from two schools (AC-4)', async () => {
    const other = await fx.school()
    const otherLeader = await fx.user()
    await fx.member({
      schoolId: other.id,
      userId: otherLeader,
      role: 'faglig_leder',
    })
    const email = `to-skoler-${randomUUID().slice(0, 8)}@example.no`
    expect((await invite(leaderUser, { email })).ok).toBe(true)
    expect(
      (
        await invite(otherLeader, {
          email,
          slug: other.slug,
          givenName: 'Annet',
        })
      ).ok,
    ).toBe(true)
    const here = await memberByEmail(email)
    const there = await memberByEmail(email, other.id)
    expect(there?.user_id).toBe(here?.user_id)
    expect(there?.given_name).toBe('Annet')
    const { rows } = await dbs.owner.query(
      'select name from "user" where id = $1',
      [here?.user_id],
    )
    expect(rows).toEqual([{ name: 'Kari Nordmann' }])
  })

  it('reuses a withdrawn row for the same email, with the typed names and role (AC-4)', async () => {
    const email = `igjen-${randomUUID().slice(0, 8)}@example.no`
    expect((await invite(leaderUser, { email })).ok).toBe(true)
    const first = await memberByEmail(email)
    // Withdrawn, as spec 0008 leaves it: no account, no token, the email kept.
    await dbs.owner.query(
      `update member set status = 'no_login', user_id = null, invited_by_member_id = null
       where id = $1`,
      [first?.id],
    )
    await dbs.owner.query(
      'update member_invite set token_hash = null, expires_at = null where member_id = $1',
      [first?.id],
    )
    expect(
      (
        await invite(leaderUser, {
          email,
          givenName: 'Kristin',
          role: 'deputy_lead',
        })
      ).ok,
    ).toBe(true)
    const again = await memberByEmail(email)
    expect(again).toMatchObject({
      id: first?.id,
      status: 'invited',
      role: 'deputy_lead',
      given_name: 'Kristin',
      user_id: first?.user_id,
    })
  })

  it('lists people by family name with role, state and actions, hiding the deactivated (AC-1)', async () => {
    const s = await fx.school()
    const lead = await fx.user()
    const leadId = await fx.member({
      schoolId: s.id,
      userId: lead,
      role: 'faglig_leder',
    })
    const gone = await fx.member({
      schoolId: s.id,
      userId: await fx.user(),
      status: 'deactivated',
    })
    await fx.member({ schoolId: s.id, anonymised: true })
    const email = `liste-${randomUUID().slice(0, 8)}@example.no`
    expect((await invite(lead, { email, slug: s.slug })).ok).toBe(true)

    const shown = await list(lead, { slug: s.slug })
    if (!shown.ok) throw new Error(shown.error)
    expect(shown.value.people.map((p) => p.id)).not.toContain(gone)
    expect(shown.value.people).toHaveLength(2)
    const self = shown.value.people.find((p) => p.id === leadId)
    expect(self).toMatchObject({
      role: 'faglig_leder',
      state: { kind: 'active' },
      actions: [],
    })
    const waiting = shown.value.people.find((p) => p.id !== leadId)
    expect(waiting).toMatchObject({
      name: 'Kari Nordmann',
      role: 'teacher',
      state: {
        kind: 'invited',
        expiry: { kind: 'until', at: new Date('2026-10-12T10:00:00Z') },
      },
      actions: ['resend', 'copyLink', 'withdraw'],
    })
    expect(JSON.stringify(shown.value)).not.toContain(email)

    const all = await list(lead, { slug: s.slug, showDeactivated: true })
    if (!all.ok) throw new Error(all.error)
    expect(all.value.people.map((p) => p.id)).toContain(gone)
    expect(
      (await list(lead, { slug: s.slug, page: 9 })).ok &&
        (await list(lead, { slug: s.slug, page: 9 })),
    ).toMatchObject({ value: { page: 1, pageCount: 1 } })
  })

  it('refuses every write in a closed school, and lists with no actions (AC-2)', async () => {
    const closed = await fx.school('closed')
    const lead = await fx.user()
    await fx.member({
      schoolId: closed.id,
      userId: lead,
      role: 'faglig_leder',
    })
    await fx.member({ schoolId: closed.id, userId: await fx.user() })
    expect(await invite(lead, { slug: closed.slug })).toEqual({
      ok: false,
      error: 'read_only',
    })
    const shown = await list(lead, { slug: closed.slug })
    if (!shown.ok) throw new Error(shown.error)
    expect(shown.value.readOnly).toBe(true)
    expect(shown.value.people.every((p) => p.actions.length === 0)).toBe(true)
  })

  it('accepts a teacher invite on the invite page and records invite_accepted (AC-8, AC-15)', async () => {
    const email = `godta-${randomUUID().slice(0, 8)}@example.no`
    const token = newInviteToken()
    expect((await invite(leaderUser, { email }, token)).ok).toBe(true)
    const invited = await memberByEmail(email)

    const ip = `198.51.100.${randomUUID()}`
    keys.push(throttleKey(ip))
    const inviteDeps: InviteDeps = {
      db: dbs.app.db,
      resolveSession: async () => undefined,
      requestFacts: () => ({ ipAddress: ip, userAgent: 'vitest' }),
      throttleKey,
      now: () => now,
    }
    const accepted = await runInviteAction(inviteDeps, {
      data: { token, password: 'et-langt-og-godt-passord' },
      handler: (ctx) =>
        acceptWithPasswordAction(ctx, {
          checkBreached: async () => 'clean',
          reportWarning: () => {},
          signIn: async () => true,
        }),
    })
    expect(accepted).toEqual({
      ok: true,
      value: { slug: school.slug, signedIn: true },
    })
    const { rows } = await dbs.owner.query(
      'select status, invited_by_member_id from member where id = $1',
      [invited?.id],
    )
    expect(rows).toEqual([{ status: 'active', invited_by_member_id: null }])
    expect(await events(invited?.id ?? '')).toEqual([
      { kind: 'member_invited', actor_member_id: leader, to_role: 'teacher' },
      {
        kind: 'invite_accepted',
        actor_member_id: invited?.id,
        to_role: null,
      },
    ])
  })
})
