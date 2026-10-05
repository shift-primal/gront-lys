import type { PlatformAction } from '@gront-lys/core/platform'
import { inviteTokenHash } from '@gront-lys/db'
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
  closeSchoolAction,
  createSchoolAction,
  getSchoolAction,
  inviteLeaderAction,
  listSchoolsAction,
  recordDpaAction,
  renameSchoolAction,
  resendLeaderInviteAction,
  setSchoolStatusAction,
  withdrawLeaderInviteAction,
} from '../../../src/features/admin/actions.ts'

// Spec 0008, AC-4 to AC-9, AC-14, AC-15: the admin bodies, driven through the platform pair as a system admin.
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
      delivery: 'link' as const,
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
        kind: 'link',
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
      delivery: 'link' as const,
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
      { schoolId: school.id, memberId, delivery: 'link' as const },
      (ctx) => resendLeaderInviteAction(ctx, withToken(tokens[1] ?? '')),
    )
    expect(resent).toEqual({
      ok: true,
      value: {
        kind: 'link',
        link: `https://app.example.no/invitasjon#t=${tokens[1]}`,
      },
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
        kind: 'link',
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

  it('leaves exactly one platform_event per write, and none for a refused one (AC-6, AC-14, AC-15)', async () => {
    const made = await run(
      'school.create',
      {
        displayName: 'Loggskolen',
        slug: slug(),
        orgNumber: '910000004',
        dpa: undefined,
      },
      createSchoolAction,
    )
    if (!made.ok) throw new Error(made.error)
    const { schoolId } = made.value
    fx.adoptSchool(schoolId)
    const read = async () => {
      const answer = await run('school.list', { schoolId }, getSchoolAction)
      if (!answer.ok) throw new Error(answer.error)
      return answer.value
    }
    const deps = {
      baseURL: 'https://app.example.no',
      newToken: () => crypto.randomUUID().replaceAll('-', '').repeat(2),
    }

    expect(
      await run(
        'school.dpa',
        {
          signedOn: '2026-10-04',
          agreementVersion: '2026-10',
          signedBy: 'Ola',
          schoolId,
          version: (await read()).version,
        },
        recordDpaAction,
      ),
    ).toMatchObject({ ok: true })
    const version = (await read()).version
    expect(
      await run(
        'school.rename',
        { schoolId, version, displayName: 'Loggskolen Vest' },
        renameSchoolAction,
      ),
    ).toMatchObject({ ok: true })
    expect(
      await run(
        'school.rename',
        { schoolId, version, displayName: 'For sent' },
        renameSchoolAction,
      ),
    ).toEqual({ ok: false, error: 'stale' })
    expect((await read()).displayName).toBe('Loggskolen Vest')

    const email = `logg-${crypto.randomUUID().slice(0, 8)}@example.no`
    expect(
      await run(
        'leader.invite',
        {
          schoolId,
          givenName: 'Kari',
          familyName: 'Nordmann',
          email,
          delivery: 'link' as const,
        },
        (ctx) => inviteLeaderAction(ctx, deps),
      ),
    ).toMatchObject({ ok: true })
    const leader = (await read()).leader
    if (leader.kind !== 'invited') throw new Error(leader.kind)
    const { rows: users } = await dbs.owner.query<{ id: string }>(
      'select id from "user" where email = $1',
      [email],
    )
    for (const u of users) fx.adopt(u.id)
    const pair = { schoolId, memberId: leader.memberId }
    expect(
      await run(
        'leader.resend',
        { ...pair, delivery: 'link' as const },
        (ctx) => resendLeaderInviteAction(ctx, deps),
      ),
    ).toMatchObject({ ok: true })
    expect(
      await run('leader.withdraw', pair, withdrawLeaderInviteAction),
    ).toMatchObject({ ok: true })

    expect(
      await run(
        'school.pause',
        { schoolId },
        setSchoolStatusAction('suspended'),
      ),
    ).toMatchObject({ ok: true })
    expect(
      await run(
        'school.pause',
        { schoolId },
        setSchoolStatusAction('suspended'),
      ),
    ).toEqual({ ok: false, error: 'invalid_transition' })
    expect((await read()).status).toBe('suspended')
    expect(
      await run('school.resume', { schoolId }, setSchoolStatusAction('active')),
    ).toMatchObject({ ok: true })

    const school = await read()
    expect(
      await run(
        'school.close',
        { schoolId, confirmSlug: school.displayName },
        closeSchoolAction,
      ),
    ).toEqual({ ok: false, error: 'confirm_mismatch' })
    expect(
      await run(
        'school.close',
        { schoolId, confirmSlug: school.slug },
        closeSchoolAction,
      ),
    ).toMatchObject({ ok: true })
    const closed = await read()
    expect(closed.status).toBe('closed')
    expect(
      await run('school.resume', { schoolId }, setSchoolStatusAction('active')),
    ).toEqual({ ok: false, error: 'school_closed' })
    expect(
      await run(
        'school.rename',
        { schoolId, version: closed.version, displayName: 'Etterpå' },
        renameSchoolAction,
      ),
    ).toEqual({ ok: false, error: 'school_closed' })

    const { rows } = await dbs.owner.query<{
      kind: string
      actor_user_id: string
    }>('select kind, actor_user_id from platform_event where school_id = $1', [
      schoolId,
    ])
    expect(rows.every((r) => r.actor_user_id === adminId)).toBe(true)
    expect(rows.map((r) => r.kind).sort()).toEqual(
      [
        'school_created',
        'dpa_recorded',
        'school_renamed',
        'leader_invited',
        'invite_resent',
        'invite_withdrawn',
        'school_paused',
        'school_resumed',
        'school_closed',
      ].sort(),
    )
  })
})
