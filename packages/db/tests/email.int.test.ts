import { randomUUID } from 'node:crypto'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  markFailed,
  markSent,
  readDeliveryStatus,
} from '../src/email-delivery.ts'
import { queueEmail, type SendEmailPayload } from '../src/jobs.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  sqlState,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

describe.skipIf(!testEnv)('email delivery (spec 0009)', () => {
  let dbs: TestDbs
  let fx: Fixture
  const ids: string[] = []

  beforeAll(() => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
  })

  afterAll(async () => {
    await dbs?.owner.query(
      `delete from graphile_worker._private_jobs j
         using graphile_worker._private_tasks t
         where t.id = j.task_id and t.identifier = 'send_email'
           and j.payload->>'deliveryId' = any ($1)`,
      [ids],
    )
    await dbs?.owner.query('delete from email_delivery where id = any ($1)', [
      ids,
    ])
    await fx?.cleanup()
    await dbs?.end()
  })

  function reset(): SendEmailPayload {
    const deliveryId = randomUUID()
    ids.push(deliveryId)
    return {
      deliveryId,
      to: 'ola@example.no',
      template: 'password_reset',
      fields: { link: 'http://localhost:3000/tilbakestill-passord?token=t' },
    }
  }

  async function stored(deliveryId: string) {
    const rows = await dbs.owner.query(
      'select status, template, user_id, school_id from email_delivery where id = $1',
      [deliveryId],
    )
    const jobs = await dbs.owner.query<{ payload: unknown; max: number }>(
      `select j.payload, j.max_attempts as max from graphile_worker._private_jobs j
         join graphile_worker._private_tasks t on t.id = j.task_id
         where t.identifier = 'send_email' and j.payload->>'deliveryId' = $1`,
      [deliveryId],
    )
    return { rows: rows.rows, jobs: jobs.rows }
  }

  describe('queueEmail (AC-1)', () => {
    it('writes the queued row and one job of 5 attempts, on the app role', async () => {
      const userId = await fx.user()
      const payload = reset()
      await queueEmail(dbs.app.db, { ...payload, userId })

      const { rows, jobs } = await stored(payload.deliveryId)
      expect(rows).toEqual([
        {
          status: 'queued',
          template: 'password_reset',
          user_id: userId,
          school_id: null,
        },
      ])
      expect(jobs).toEqual([{ payload, max: 5 }])
    })

    it('throws on a repeated delivery id and leaves one row and one job', async () => {
      const payload = reset()
      await queueEmail(dbs.app.db, payload)
      expect(await sqlState(queueEmail(dbs.app.db, payload))).toBe('23505')

      const { rows, jobs } = await stored(payload.deliveryId)
      expect(rows).toHaveLength(1)
      expect(jobs).toHaveLength(1)
    })

    it('leaves no row when queueing the job fails', async () => {
      const payload = reset()
      await expect(
        dbs.app.db.transaction(async (tx) => {
          await queueEmail(tx, payload)
          await tx.execute(sql`select 1 / 0`)
        }),
      ).rejects.toThrow()
      const { rows, jobs } = await stored(payload.deliveryId)
      expect(rows).toEqual([])
      expect(jobs).toEqual([])
    })

    it('commits as a savepoint on the platform role, with the caller', async () => {
      const school = await fx.school()
      const payload = reset()
      await dbs.platform.db.transaction(async (tx) => {
        await queueEmail(tx, { ...payload, schoolId: school.id })
      })
      const { rows, jobs } = await stored(payload.deliveryId)
      expect(rows).toHaveLength(1)
      expect(jobs).toHaveLength(1)
    })
  })

  describe('access (AC-9)', () => {
    it('the app role cannot read, change or delete a row', async () => {
      const payload = reset()
      await queueEmail(dbs.app.db, payload)
      const id = payload.deliveryId
      for (const statement of [
        sql`select id from email_delivery where id = ${id}`,
        sql`update email_delivery set status = 'sent', sent_at = now() where id = ${id}`,
        sql`delete from email_delivery where id = ${id}`,
      ]) {
        expect(await sqlState(dbs.app.db.execute(statement))).toBe('42501')
      }
    })

    it.each([
      ['the app role', 'app'],
      ['the platform role', 'platform'],
    ] as const)(
      '%s cannot insert a row past its first state',
      async (_, role) => {
        const id = randomUUID()
        ids.push(id)
        expect(
          await sqlState(
            dbs[role].db.execute(
              sql`insert into email_delivery (id, template, status, sent_at) values (${id}, 'password_reset', 'sent', now())`,
            ),
          ),
        ).toBe('42501')
      },
    )

    it('the platform role reads, moves and deletes a row', async () => {
      const payload = reset()
      await queueEmail(dbs.app.db, payload)
      const deliveryId = payload.deliveryId
      const now = new Date()

      expect(await readDeliveryStatus(dbs.platform.db, { deliveryId })).toBe(
        'queued',
      )
      expect(
        await markSent(dbs.platform.db, {
          deliveryId,
          now,
          providerMessageId: `test-${deliveryId}`,
        }),
      ).toBe(true)
      expect(await readDeliveryStatus(dbs.platform.db, { deliveryId })).toBe(
        'sent',
      )
      // Only from `queued`: a second write changes nothing.
      expect(
        await markFailed(dbs.platform.db, {
          deliveryId,
          now,
          reason: 'transport_disabled',
        }),
      ).toBe(false)
      const { rowCount } = await dbs.platform.pool.query(
        'delete from email_delivery where id = $1',
        [deliveryId],
      )
      expect(rowCount).toBe(1)
      expect(
        await readDeliveryStatus(dbs.platform.db, { deliveryId }),
      ).toBeUndefined()
    })

    it('marks failed with its reason, and the check holds reason and status together', async () => {
      const payload = reset()
      await queueEmail(dbs.app.db, payload)
      const deliveryId = payload.deliveryId
      expect(
        await markFailed(dbs.platform.db, {
          deliveryId,
          now: new Date(),
          reason: 'transport_disabled',
        }),
      ).toBe(true)
      expect(
        await sqlState(
          dbs.platform.db.execute(
            sql`update email_delivery set fail_reason = null where id = ${deliveryId}`,
          ),
        ),
      ).toBe('23514')
    })
  })
})
