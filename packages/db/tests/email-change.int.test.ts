import { randomUUID } from 'node:crypto'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  cancelEmailChange,
  pendingEmailChange,
  requestEmailChange,
  useEmailChangeLink,
} from '../src/email-change.ts'
import { newInviteToken } from '../src/invite-token.ts'
import { withAccount } from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

const baseURL = 'http://localhost:3000'
const facts = { ipAddress: '192.0.2.10', userAgent: 'vitest' }

// Spec 0014, AC-10: changing the sign in email on the real database, on the app role.
describe.skipIf(!testEnv)('email change (spec 0014, AC-10)', () => {
  let dbs: TestDbs
  let fx: Fixture

  beforeAll(() => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  const newAddress = () => `ny-${randomUUID()}@example.no`

  async function account(verified: boolean) {
    const created = await fx.account()
    await dbs.owner.query(
      'update "user" set email_verified = $2 where id = $1',
      [created.id, verified],
    )
    return created
  }

  async function sessionFor(userId: string): Promise<string> {
    const { rows } = await dbs.owner.query<{ id: string }>(
      `insert into session (user_id, token, expires_at)
         values ($1, $2, now() + interval '1 day') returning id`,
      [userId, randomUUID()],
    )
    const id = rows[0]?.id
    if (!id) throw new Error('no session')
    return id
  }

  async function request(
    userId: string,
    newEmail: string,
    now = new Date(),
  ): Promise<{ token: string; deliveryId: string; result: unknown }> {
    const token = newInviteToken()
    const deliveryId = randomUUID()
    const sessionId = await sessionFor(userId)
    const result = await withAccount(dbs.app.db, { userId }, (tx) =>
      requestEmailChange(tx, {
        userId,
        newEmail,
        token,
        deliveryId,
        baseURL,
        now,
        sessionId,
        facts,
      }),
    )
    return { token, deliveryId, result }
  }

  function open(
    token: string,
    extra: { keepSessionId?: string; now?: Date } = {},
  ) {
    return useEmailChangeLink(dbs.app.db, {
      token,
      nextToken: newInviteToken(),
      deliveryId: randomUUID(),
      baseURL,
      now: extra.now ?? new Date(),
      keepSessionId: extra.keepSessionId,
      facts,
    })
  }

  async function deliveries(userId: string) {
    const { rows } = await dbs.owner.query<{ template: string }>(
      'select template from email_delivery where user_id = $1 order by queued_at',
      [userId],
    )
    return rows.map((r) => r.template)
  }

  async function kinds(userId: string) {
    const { rows } = await dbs.owner.query<{ kind: string }>(
      'select kind from account_event where user_id = $1 order by at',
      [userId],
    )
    return rows.map((r) => r.kind)
  }

  async function userRow(userId: string) {
    const { rows } = await dbs.owner.query<{
      email: string
      email_verified: boolean
    }>('select email, email_verified from "user" where id = $1', [userId])
    return rows[0]
  }

  it('asks a verified address to approve first, then the new address, then changes the email and cleans up (AC-10)', async () => {
    const person = await account(true)
    const target = newAddress()
    const { token, result } = await request(person.id, target)
    expect(result).toEqual({ ok: true, value: { sentTo: 'current' } })
    expect(await deliveries(person.id)).toEqual(['email_change_approve'])
    expect(
      await pendingEmailChange(dbs.app.db, {
        userId: person.id,
        now: new Date(),
      }),
    ).toEqual({ newEmail: target })

    const approved = await open(token)
    expect(approved).toEqual({ ok: true, value: { next: 'check_new' } })
    expect(await deliveries(person.id)).toEqual([
      'email_change_approve',
      'email_change_confirm',
    ])
    // The old address still signs in until the last link.
    expect((await userRow(person.id))?.email).toBe(person.email)
    // The approval link works once.
    expect(await open(token)).toEqual({ ok: false, error: 'invalid_link' })

    const { rows: link } = await dbs.owner.query<{ step: string }>(
      'select step from email_change where user_id = $1',
      [person.id],
    )
    expect(link[0]?.step).toBe('confirm_new')
  })

  it('changes the email at the new address’s link, keeps only the opening browser’s session, and forgets browsers and reset links', async () => {
    const person = await account(false)
    const target = newAddress()
    const { token, result } = await request(person.id, target)
    expect(result).toEqual({ ok: true, value: { sentTo: 'new' } })
    expect(await deliveries(person.id)).toEqual(['email_change_confirm'])

    const keep = await sessionFor(person.id)
    await sessionFor(person.id)
    await dbs.owner.query(
      `insert into verification (identifier, value, expires_at) values
         ($1, $3, now() + interval '30 days'),
         ($2, $3, now() + interval '1 hour')`,
      [
        `trust-device-${randomUUID()}`,
        `reset-password:${randomUUID()}`,
        person.id,
      ],
    )

    expect(await open(token, { keepSessionId: keep })).toEqual({
      ok: true,
      value: { next: 'changed' },
    })
    expect(await userRow(person.id)).toEqual({
      email: target,
      email_verified: true,
    })
    const { rows: left } = await dbs.owner.query<{ id: string }>(
      'select id from session where user_id = $1',
      [person.id],
    )
    expect(left.map((r) => r.id)).toEqual([keep])
    const { rows: verifications } = await dbs.owner.query(
      'select 1 from verification where value = $1',
      [person.id],
    )
    expect(verifications).toHaveLength(0)
    const { rows: pending } = await dbs.owner.query(
      'select 1 from email_change where user_id = $1',
      [person.id],
    )
    expect(pending).toHaveLength(0)
    expect(await kinds(person.id)).toEqual([
      'email_change_requested',
      'email_changed',
    ])
    expect(await open(token)).toEqual({ ok: false, error: 'invalid_link' })
  })

  it('answers email_taken and changes nothing when the new address is in use at the last link', async () => {
    const person = await account(false)
    const other = await fx.account()
    // The form answers the same for a taken address.
    const { token, result } = await request(person.id, other.email)
    expect(result).toEqual({ ok: true, value: { sentTo: 'new' } })
    expect(await open(token)).toEqual({ ok: false, error: 'email_taken' })
    expect((await userRow(person.id))?.email).toBe(person.email)
  })

  it('refuses the current address, and only the newest request’s link works', async () => {
    const person = await account(false)
    const same = await request(person.id, person.email)
    expect(same.result).toEqual({ ok: false, error: 'same_email' })

    const first = await request(person.id, newAddress())
    const second = await request(person.id, newAddress())
    expect(await open(first.token)).toEqual({
      ok: false,
      error: 'invalid_link',
    })
    expect(await open(second.token)).toMatchObject({ ok: true })
  })

  it('changes the email once when the same link opens twice at the same moment', async () => {
    const person = await account(false)
    const target = newAddress()
    const { token } = await request(person.id, target)
    const opened = await Promise.all([open(token), open(token)])
    expect(opened).toContainEqual({ ok: true, value: { next: 'changed' } })
    expect(opened).toContainEqual({ ok: false, error: 'invalid_link' })
    expect((await userRow(person.id))?.email).toBe(target)
    expect(
      (await kinds(person.id)).filter((k) => k === 'email_changed'),
    ).toHaveLength(1)
  })

  it('gives one address to one account when two take it at the same moment', async () => {
    const [one, two] = await Promise.all([account(false), account(false)])
    const target = newAddress()
    const links = await Promise.all([
      request(one.id, target),
      request(two.id, target),
    ])
    const opened = await Promise.all(links.map((l) => open(l.token)))
    expect(opened).toContainEqual({ ok: true, value: { next: 'changed' } })
    expect(opened).toContainEqual({ ok: false, error: 'email_taken' })
    const emails = [
      (await userRow(one.id))?.email,
      (await userRow(two.id))?.email,
    ]
    expect(emails.filter((e) => e === target)).toHaveLength(1)
    expect(emails).toContain(emails[0] === target ? two.email : one.email)
  })

  it('stops a link after its hour, and "Avbryt" stops it at once', async () => {
    const person = await account(false)
    const hourAgo = new Date(Date.now() - 61 * 60 * 1000)
    const old = await request(person.id, newAddress(), hourAgo)
    expect(await open(old.token)).toEqual({ ok: false, error: 'invalid_link' })
    expect(
      await pendingEmailChange(dbs.app.db, {
        userId: person.id,
        now: new Date(),
      }),
    ).toBeUndefined()

    const live = await request(person.id, newAddress())
    expect(await cancelEmailChange(dbs.app.db, { userId: person.id })).toBe(
      true,
    )
    expect(await open(live.token)).toEqual({ ok: false, error: 'invalid_link' })
  })
})
