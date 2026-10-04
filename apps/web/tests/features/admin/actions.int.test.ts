import type { PlatformAction } from '@gront-lys/core/platform'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from '../../../../../packages/db/tests/support/test-db.ts'
import {
  type PlatformHandlerContext,
  runPlatformAction,
} from '../../../src/features/access/platform-fn.ts'
import {
  checkOrgNumberAction,
  createSchoolAction,
  getSchoolAction,
  inviteLeaderAction,
  listSchoolsAction,
  recordDpaAction,
  resendLeaderInviteAction,
  withdrawLeaderInviteAction,
} from '../../../src/features/admin/actions.ts'
import { inviteTokenHash } from '../../../src/features/invite/token.ts'

// Spec 0008, AC-4 to AC-8: the admin bodies, driven through the platform pair as a system admin.
describe.skipIf(!testEnv)('the admin actions', () => {
  let dbs: TestDbs
  let fx: Fixture
  let adminId: string
  const now = new Date('2026-10-04T10:00:00Z')

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    adminId = await fx.user()
    await dbs.owner.query('insert into system_admin (user_id) values ($1)', [
      adminId,
    ])
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function run<D, T>(
    action: PlatformAction,
    data: D,
    handler: (ctx: PlatformHandlerContext<D>) => Promise<T>,
  ) {
    return runPlatformAction(
      {
        db: dbs.platform.db,
        resolveUserId: async () => adminId,
        logger: { warn: () => {} },
        now: () => now,
      },
      { action, data, handler },
    )
  }

  function slug(): string {
    return `adm-${crypto.randomUUID().slice(0, 8)}`
  }

  it('creates a school, refuses an agreement dated after today in Oslo, and lands it in the list', async () => {
    const tooLate = await run(
      'school.create',
      {
        displayName: 'Fremtid',
        slug: slug(),
        orgNumber: '910000004',
        dpa: {
          signedOn: '2026-10-05',
          agreementVersion: 'v1',
          signedBy: 'A B',
        },
      },
      createSchoolAction,
    )
    expect(tooLate).toEqual({ ok: false, error: 'date_in_future' })

    const address = slug()
    const made = await run(
      'school.create',
      {
        displayName: 'Åsane Trafikkskole',
        slug: address,
        orgNumber: '910000004',
        dpa: undefined,
      },
      createSchoolAction,
    )
    if (!made.ok) throw new Error(made.error)
    const { schoolId } = made.value
    fx.adoptSchool(schoolId)

    const read = await run('school.list', { schoolId }, getSchoolAction)
    expect(read).toMatchObject({
      ok: true,
      value: { slug: address, dpa: undefined, leader: { kind: 'none' } },
    })
    const shared = await run(
      'school.list',
      { orgNumber: '910000004' },
      checkOrgNumberAction,
    )
    expect(shared.ok && shared.value.sharedWith).toBeGreaterThan(0)
    const unknown = await run(
      'school.list',
      { schoolId: crypto.randomUUID() },
      getSchoolAction,
    )
    expect(unknown).toEqual({ ok: false, error: 'not_found' })
  })

  it('records the agreement against the loaded version, then invites a leader and answers the link once', async () => {
    const made = await run(
      'school.create',
      {
        displayName: 'Lenkeskolen',
        slug: slug(),
        orgNumber: '910000004',
        dpa: undefined,
      },
      createSchoolAction,
    )
    if (!made.ok) throw new Error(made.error)
    const { schoolId } = made.value
    fx.adoptSchool(schoolId)
    const invite = {
      schoolId,
      givenName: 'Kari',
      familyName: 'Nordmann',
      email: `kari-${crypto.randomUUID().slice(0, 8)}@example.no`,
    }
    const deps = {
      baseURL: 'https://app.example.no',
      newToken: () => 'x'.repeat(43),
    }

    const noDpa = await run('leader.invite', invite, (ctx) =>
      inviteLeaderAction(ctx, deps),
    )
    expect(noDpa).toEqual({ ok: false, error: 'dpa_missing' })

    const loaded = await run('school.list', { schoolId }, getSchoolAction)
    if (!loaded.ok) throw new Error(loaded.error)
    const dpa = {
      signedOn: '2026-10-04',
      agreementVersion: '2026-10',
      signedBy: 'Ola',
    }
    const recorded = await run(
      'school.dpa',
      { ...dpa, schoolId, version: loaded.value.version },
      recordDpaAction,
    )
    expect(recorded.ok).toBe(true)
    const stale = await run(
      'school.dpa',
      { ...dpa, schoolId, version: loaded.value.version },
      recordDpaAction,
    )
    expect(stale).toEqual({ ok: false, error: 'stale' })

    const invited = await run('leader.invite', invite, (ctx) =>
      inviteLeaderAction(ctx, deps),
    )
    expect(invited).toEqual({
      ok: true,
      value: {
        link: `https://app.example.no/invitasjon#t=${'x'.repeat(43)}`,
        keptOldName: false,
      },
    })
    const { rows } = await dbs.owner.query<{
      token_hash: string
      user_id: string
    }>(
      `select i.token_hash, m.user_id from member_invite i
         join member m on m.id = i.member_id where i.school_id = $1`,
      [schoolId],
    )
    expect(rows[0]?.token_hash).toBe(inviteTokenHash('x'.repeat(43)))
    if (rows[0]) fx.adopt(rows[0].user_id)

    const after = await run('school.list', { schoolId }, getSchoolAction)
    expect(after.ok && after.value.leader).toMatchObject({
      kind: 'invited',
      email: invite.email,
    })
    // A page past the end shows the last page (AC-4).
    const list = await run('school.list', { page: 100000 }, listSchoolsAction)
    expect(list.ok && list.value.page).toBe(list.ok && list.value.pageCount)
  })

  it('resends a new link once, withdraws, and re invites the same email on the same row (AC-8, AC-9)', async () => {
    const school = await fx.school()
    const email = `leder-${crypto.randomUUID().slice(0, 8)}@example.no`
    const invite = {
      schoolId: school.id,
      givenName: 'Kari',
      familyName: 'Nordmann',
      email,
    }
    const tokens = ['a', 'b', 'c'].map((c) => c.repeat(43))
    const withToken = (token: string) => ({
      baseURL: 'https://app.example.no',
      newToken: () => token,
    })
    const first = await run('leader.invite', invite, (ctx) =>
      inviteLeaderAction(ctx, withToken(tokens[0] ?? '')),
    )
    expect(first.ok).toBe(true)
    const loaded = await run(
      'school.list',
      { schoolId: school.id },
      getSchoolAction,
    )
    if (!loaded.ok || loaded.value.leader.kind !== 'invited') {
      throw new Error('no waiting invite')
    }
    const memberId = loaded.value.leader.memberId
    const { rows: users } = await dbs.owner.query<{ id: string }>(
      'select id from "user" where email = $1',
      [email],
    )
    for (const u of users) fx.adopt(u.id)

    const resent = await run(
      'leader.resend',
      { schoolId: school.id, memberId },
      (ctx) => resendLeaderInviteAction(ctx, withToken(tokens[1] ?? '')),
    )
    expect(resent).toEqual({
      ok: true,
      value: { link: `https://app.example.no/invitasjon#t=${tokens[1]}` },
    })
    const hash = async () =>
      (
        await dbs.owner.query<{ token_hash: string | null }>(
          'select token_hash from member_invite where member_id = $1',
          [memberId],
        )
      ).rows[0]?.token_hash
    expect(await hash()).toBe(inviteTokenHash(tokens[1] ?? ''))

    expect(
      await run(
        'leader.withdraw',
        { schoolId: school.id, memberId },
        withdrawLeaderInviteAction,
      ),
    ).toEqual({ ok: true, value: undefined })
    expect(await hash()).toBeNull()
    expect(
      await run(
        'leader.withdraw',
        { schoolId: school.id, memberId },
        withdrawLeaderInviteAction,
      ),
    ).toEqual({ ok: false, error: 'not_found' })

    const again = await run(
      'leader.invite',
      { ...invite, givenName: 'Karianne' },
      (ctx) => inviteLeaderAction(ctx, withToken(tokens[2] ?? '')),
    )
    expect(again).toEqual({
      ok: true,
      value: {
        link: `https://app.example.no/invitasjon#t=${tokens[2]}`,
        keptOldName: true,
      },
    })
    const { rows } = await dbs.owner.query(
      `select kind from platform_event where member_id = $1 order by created_at, kind`,
      [memberId],
    )
    expect(rows.map((r) => r.kind)).toEqual([
      'leader_invited',
      'invite_resent',
      'invite_withdrawn',
      'leader_invited',
    ])
  })
})
