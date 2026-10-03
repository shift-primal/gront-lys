import type { SQL } from 'drizzle-orm'
import { PgDialect } from 'drizzle-orm/pg-core'
import { describe, expect, it, vi } from 'vitest'
import type { Db } from '../src/client.ts'
import {
  queueSendEmail,
  type SendEmailPayload,
  sendEmailPayloadSchema,
} from '../src/jobs.ts'

const payload: SendEmailPayload = {
  to: 'ola@example.no',
  template: 'password_reset',
  link: 'https://grontlys.example.no/tilbakestill-passord?token=abc',
}

function fakeDb() {
  const execute = vi.fn(async (_query: SQL) => ({ rows: [] }))
  return { db: { execute } as unknown as Db, execute }
}

// The SQL text and the bound values of the one statement the fake db received.
function sentQuery(execute: ReturnType<typeof fakeDb>['execute']) {
  const [query] = execute.mock.calls[0] ?? []
  if (!query) throw new Error('expected one statement')
  return new PgDialect().sqlToQuery(query)
}

describe('sendEmailPayloadSchema (spec 0006, AC-7, AC-15)', () => {
  it('accepts an address, the reset template and an http or https link', () => {
    expect(sendEmailPayloadSchema.parse(payload)).toEqual(payload)
    expect(
      sendEmailPayloadSchema.safeParse({
        ...payload,
        link: 'http://localhost:3000/tilbakestill-passord?token=abc',
      }).success,
    ).toBe(true)
  })

  it('refuses a link that is not http or https', () => {
    for (const link of [
      'javascript:alert(1)',
      'ftp://grontlys.example.no/x',
      'not a link',
    ]) {
      expect(
        sendEmailPayloadSchema.safeParse({ ...payload, link }).success,
      ).toBe(false)
    }
  })

  it('refuses a bad address and an unknown template', () => {
    expect(
      sendEmailPayloadSchema.safeParse({ ...payload, to: 'ola' }).success,
    ).toBe(false)
    expect(
      sendEmailPayloadSchema.safeParse({ ...payload, template: 'welcome' })
        .success,
    ).toBe(false)
  })
})

describe('queueSendEmail', () => {
  it('queues through app_queue_send_email, the one job the app role may add', async () => {
    const { db, execute } = fakeDb()

    await queueSendEmail(db, payload)

    expect(execute).toHaveBeenCalledOnce()
    const { sql, params } = sentQuery(execute)
    expect(sql).toMatch(/^select app_queue_send_email\(\$1::json\)$/)
    expect(JSON.parse(String(params[0]))).toEqual(payload)
  })

  it('sends only the address, the template and the link, whatever else the caller passes', async () => {
    const { db, execute } = fakeDb()

    await queueSendEmail(db, {
      ...payload,
      name: 'Ola Nordmann',
      school: 'Trafikkskole Sør',
    } as SendEmailPayload)

    const { params } = sentQuery(execute)
    expect(Object.keys(JSON.parse(String(params[0]))).sort()).toEqual([
      'link',
      'template',
      'to',
    ])
  })

  it('throws on a bad payload and never reaches the database', async () => {
    const { db, execute } = fakeDb()

    await expect(
      queueSendEmail(db, { ...payload, link: 'javascript:alert(1)' }),
    ).rejects.toThrow()
    expect(execute).not.toHaveBeenCalled()
  })
})
