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
      value: { link: `https://app.example.no/invitasjon#t=${'x'.repeat(43)}` },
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
})
