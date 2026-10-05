import { randomUUID } from 'node:crypto'
import { inviteExpiresAt } from '@gront-lys/core/tenancy'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { cleanupAuth } from '../src/auth.ts'
import { issueInviteForEmail } from '../src/email-delivery.ts'
import { acceptInvite, findInviteByToken, withInvite } from '../src/invite.ts'
import { inviteTokenHash, newInviteToken } from '../src/invite-token.ts'
import {
  inviteLeader,
  type LeaderDelivery,
  readSchoolForAdmin,
  resendLeaderInvite,
  withdrawLeaderInvite,
} from '../src/provisioning.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  sqlState,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

const noFacts = { ipAddress: undefined, userAgent: undefined }

// Spec 0009, AC-12 to AC-15: a leader invite by email on the real database, with the worker's
// side (`member_invite_issue_for_email`) called as the worker calls it.
describe.skipIf(!testEnv)('leader invite by email (spec 0009)', () => {
  let dbs: TestDbs
  let fx: Fixture
  let run = 0

  beforeAll(() => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
  })

  afterAll(async () => {
    await dbs?.owner.query(
      `delete from graphile_worker._private_jobs j
         using graphile_worker._private_tasks t
         where t.id = j.task_id and t.identifier = 'send_email'
           and j.payload->>'template' = 'leader_invite'
           and j.payload->>'to' like 'epost-invite-%'`,
    )
    await fx?.cleanup()
    await dbs?.end()
  })

  const address = () =>
    `epost-invite-${process.pid}-${Date.now()}-${++run}@example.no`

  const byEmail = (): LeaderDelivery & { kind: 'email' } => ({
    kind: 'email',
    deliveryId: randomUUID(),
    placeholderHash: inviteTokenHash(newInviteToken()),
  })

  const byLink = (token: string): LeaderDelivery => ({
    kind: 'link',
    tokenHash: inviteTokenHash(token),
  })

  async function invite(schoolId: string, delivery: LeaderDelivery) {
    const actor = await fx.user()
    const email = address()
    const now = new Date()
    const result = await dbs.platform.db.transaction((tx) =>
      inviteLeader(tx, {
        actorUserId: actor,
        schoolId,
        givenName: 'Kari',
        familyName: 'Nordmann',
        email,
        delivery,
        expiresAt: inviteExpiresAt(now),
        now,
      }),
    )
    if (!result.ok) throw new Error(result.error)
    const { rows } = await dbs.owner.query<{ id: string }>(
      'select id from "user" where email = $1',
      [email],
    )
    for (const r of rows) fx.adopt(r.id)
    return { actor, email, memberId: result.value.memberId }
  }

  function resend(
    w: { actor: string; memberId: string },
    schoolId: string,
    delivery: LeaderDelivery,
  ) {
    const now = new Date()
    return dbs.platform.db.transaction((tx) =>
      resendLeaderInvite(tx, {
        actorUserId: w.actor,
        schoolId,
        memberId: w.memberId,
        delivery,
        expiresAt: inviteExpiresAt(now),
        now,
      }),
    )
  }

  // What the worker does when it sends: a new token, its hash on the invite.
  async function issue(deliveryId: string) {
    const token = newInviteToken()
    const issued = await issueInviteForEmail(dbs.platform.db, {
      deliveryId,
      tokenHash: inviteTokenHash(token),
      expiresAt: inviteExpiresAt(new Date()),
    })
    return { issued, token }
  }

  async function inviteRow(memberId: string) {
    const { rows } = await dbs.owner.query<{
      token_hash: string | null
      delivery_id: string | null
      expires_at: Date | null
    }>(
      'select token_hash, delivery_id, expires_at from member_invite where member_id = $1',
      [memberId],
    )
    return rows[0]
  }

  async function accept(token: string) {
    const found = await findInviteByToken(dbs.app.db, {
      tokenHash: inviteTokenHash(token),
    })
    if (!found) return { ok: false as const, error: 'not found' }
    return withInvite(dbs.app.db, found, (tx) =>
      acceptInvite(tx, {
        ...found,
        tokenHash: inviteTokenHash(token),
        now: new Date(),
        passwordHash: 'scrypt-hash-for-test',
        facts: noFacts,
      }),
    )
  }

  const verified = async (email: string) =>
    (
      await dbs.owner.query<{ v: boolean }>(
        'select email_verified as v from "user" where email = $1',
        [email],
      )
    ).rows[0]?.v

  it('queues the row and one job with the school name and no link, and keeps the invite live with a throwaway hash (AC-12)', async () => {
    const s = await fx.school()
    const delivery = byEmail()
    const w = await invite(s.id, delivery)

    expect(await inviteRow(w.memberId)).toMatchObject({
      token_hash: delivery.placeholderHash,
      delivery_id: delivery.deliveryId,
    })
    const { rows: deliveries } = await dbs.owner.query(
      'select status, template, school_id from email_delivery where id = $1',
      [delivery.deliveryId],
    )
    expect(deliveries).toEqual([
      { status: 'queued', template: 'leader_invite', school_id: s.id },
    ])
    const { rows: jobs } = await dbs.owner.query<{ payload: unknown }>(
      `select j.payload from graphile_worker._private_jobs j
         join graphile_worker._private_tasks t on t.id = j.task_id
         where t.identifier = 'send_email' and j.payload->>'deliveryId' = $1`,
      [delivery.deliveryId],
    )
    const { rows: names } = await dbs.owner.query<{ name: string }>(
      'select display_name as name from school where id = $1',
      [s.id],
    )
    expect(jobs).toEqual([
      {
        payload: {
          deliveryId: delivery.deliveryId,
          to: w.email,
          template: 'leader_invite',
          fields: { schoolName: names[0]?.name },
        },
      },
    ])
    const admin = await dbs.platform.db.transaction((tx) =>
      readSchoolForAdmin(tx, { schoolId: s.id, now: new Date() }),
    )
    expect(admin?.leader).toMatchObject({
      kind: 'invited',
      inviteEmail: { status: 'queued' },
    })
  })

  it('the worker sets the token, and accepting the emailed link marks the address verified (AC-13, AC-15)', async () => {
    const s = await fx.school()
    const delivery = byEmail()
    const w = await invite(s.id, delivery)
    const { issued, token } = await issue(delivery.deliveryId)
    expect(issued).toBe(true)
    expect((await inviteRow(w.memberId))?.token_hash).toBe(
      inviteTokenHash(token),
    )
    expect(await verified(w.email)).toBe(false)
    expect(await accept(token)).toEqual({ ok: true, value: { slug: s.slug } })
    expect(await verified(w.email)).toBe(true)
  })

  it('a copied link leaves the address unverified (AC-15)', async () => {
    const s = await fx.school()
    const token = newInviteToken()
    const w = await invite(s.id, byLink(token))
    expect((await inviteRow(w.memberId))?.delivery_id).toBeNull()
    expect(await accept(token)).toMatchObject({ ok: true })
    expect(await verified(w.email)).toBe(false)
  })

  it('a copied link takes over before the job runs: the job is superseded and the copied link works (AC-12, AC-13)', async () => {
    const s = await fx.school()
    const delivery = byEmail()
    const w = await invite(s.id, delivery)
    const copied = newInviteToken()
    expect(await resend(w, s.id, byLink(copied))).toMatchObject({ ok: true })
    expect((await inviteRow(w.memberId))?.delivery_id).toBeNull()

    expect((await issue(delivery.deliveryId)).issued).toBe(false)
    expect((await inviteRow(w.memberId))?.token_hash).toBe(
      inviteTokenHash(copied),
    )
    expect(await accept(copied)).toMatchObject({ ok: true })
  })

  it('a withdraw supersedes the job and clears the delivery (AC-12, AC-13)', async () => {
    const s = await fx.school()
    const delivery = byEmail()
    const w = await invite(s.id, delivery)
    await dbs.platform.db.transaction((tx) =>
      withdrawLeaderInvite(tx, {
        actorUserId: w.actor,
        schoolId: s.id,
        memberId: w.memberId,
        now: new Date(),
      }),
    )
    expect(await inviteRow(w.memberId)).toMatchObject({
      token_hash: null,
      delivery_id: null,
    })
    expect((await issue(delivery.deliveryId)).issued).toBe(false)
  })

  it('a second email supersedes the first, and keeps the link the person has until the worker sends (AC-12, AC-13)', async () => {
    const s = await fx.school()
    const first = byEmail()
    const w = await invite(s.id, first)
    const sent = await issue(first.deliveryId)
    const before = await inviteRow(w.memberId)

    const second = byEmail()
    expect(await resend(w, s.id, second)).toEqual({
      ok: true,
      value: { email: w.email },
    })
    // Same hash and expiry: the first email's link still works.
    expect(await inviteRow(w.memberId)).toEqual({
      ...before,
      delivery_id: second.deliveryId,
    })
    expect(
      await findInviteByToken(dbs.app.db, {
        tokenHash: inviteTokenHash(sent.token),
      }),
    ).toBeDefined()

    expect((await issue(first.deliveryId)).issued).toBe(false)
    const fresh = await issue(second.deliveryId)
    expect(fresh.issued).toBe(true)
    expect(
      await findInviteByToken(dbs.app.db, {
        tokenHash: inviteTokenHash(sent.token),
      }),
    ).toBeUndefined()
    expect(await accept(fresh.token)).toMatchObject({ ok: true })
  })

  it('does not issue in a closed school (AC-13)', async () => {
    const s = await fx.school()
    const delivery = byEmail()
    await invite(s.id, delivery)
    await dbs.owner.query(
      `update school set status = 'closed', closed_at = now() where id = $1`,
      [s.id],
    )
    expect((await issue(delivery.deliveryId)).issued).toBe(false)
  })

  it('lets only the platform role call member_invite_issue_for_email (AC-9, AC-13)', async () => {
    expect(
      await sqlState(
        dbs.app.db.execute(
          sql`select member_invite_issue_for_email(${randomUUID()}::uuid, ${'0'.repeat(64)}, now())`,
        ),
      ),
    ).toBe('42501')
  })

  it('auth_cleanup clears the token and delivery of an emailed invite expired 31 days ago (AC-13)', async () => {
    const s = await fx.school()
    const delivery = byEmail()
    const w = await invite(s.id, delivery)
    await dbs.owner.query(
      `update member_invite set expires_at = now() - interval '31 days' where member_id = $1`,
      [w.memberId],
    )
    await cleanupAuth({
      app: dbs.app.db,
      platform: dbs.platform.db,
      now: new Date(),
    })
    expect(await inviteRow(w.memberId)).toMatchObject({
      token_hash: null,
      delivery_id: null,
    })
  })
})
