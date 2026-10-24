import type { SQL } from 'drizzle-orm'
import { PgDialect } from 'drizzle-orm/pg-core'
import { describe, expect, it, vi } from 'vitest'
import type { Db } from '../src/client.ts'
import {
  queueEmail,
  type SendEmailPayload,
  sendEmailPayloadSchema,
} from '../src/jobs.ts'

const payload: SendEmailPayload = {
  deliveryId: '0199f0a4-7c1e-7d3a-9b2f-2a4c6e8f0a1b',
  to: 'ola@example.no',
  template: 'password_reset',
  fields: {
    link: 'https://grontlys.example.no/tilbakestill-passord?token=abc',
  },
}

// A db whose transaction hands its callback a tx that records the row insert and the queue call.
function fakeDb() {
  const values = vi.fn(async (_row: Record<string, unknown>) => {})
  const insert = vi.fn(() => ({ values }))
  const execute = vi.fn(async (_query: SQL) => ({ rows: [] }))
  const transaction = vi.fn(async (fn: (tx: unknown) => Promise<void>) =>
    fn({ insert, execute }),
  )
  return { db: { transaction } as unknown as Db, transaction, values, execute }
}

// The SQL text and the bound values of the one statement the fake tx received.
function sentQuery(execute: ReturnType<typeof fakeDb>['execute']) {
  const [query] = execute.mock.calls[0] ?? []
  if (!query) throw new Error('expected one statement')
  return new PgDialect().sqlToQuery(query)
}

describe('sendEmailPayloadSchema (spec 0009, AC-1, AC-3)', () => {
  it('accepts a delivery id, an address, the reset template and an http or https link', () => {
    expect(sendEmailPayloadSchema.parse(payload)).toEqual(payload)
    expect(
      sendEmailPayloadSchema.safeParse({
        ...payload,
        fields: {
          link: 'http://localhost:3000/tilbakestill-passord?token=abc',
        },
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
        sendEmailPayloadSchema.safeParse({ ...payload, fields: { link } })
          .success,
      ).toBe(false)
    }
  })

  it('refuses a field the template does not name, so no free text rides along', () => {
    expect(
      sendEmailPayloadSchema.safeParse({
        ...payload,
        fields: { ...payload.fields, note: 'Eleven har epilepsi' },
      }).success,
    ).toBe(false)
  })

  it('refuses a bad address, a bad delivery id, the old shape and an unknown template', () => {
    for (const bad of [
      { ...payload, to: 'ola' },
      { ...payload, deliveryId: 'abc' },
      { ...payload, template: 'welcome' },
      { to: payload.to, template: 'password_reset', link: payload.fields.link },
    ]) {
      expect(sendEmailPayloadSchema.safeParse(bad).success).toBe(false)
    }
  })
})

describe('the new case fields (spec 0037, AC-5)', () => {
  const newCase = {
    deliveryId: payload.deliveryId,
    to: 'kari@example.no',
    template: 'new_case',
    fields: {
      schoolName: 'Eksempel Trafikkskole',
      slug: 'eksempel',
      caseType: 'tea_deviation',
      reference: 'TEA-12',
      dueOn: '2026-10-28',
    },
  } as const

  it('takes the school, the kind, a reference of that kind and a deadline, which may be left out', () => {
    expect(sendEmailPayloadSchema.parse(newCase)).toEqual(newCase)
    const { dueOn: _, ...noDeadline } = newCase.fields
    expect(
      sendEmailPayloadSchema.safeParse({ ...newCase, fields: noDeadline })
        .success,
    ).toBe(true)
  })

  it('refuses anything from the report, a reference of another kind, another type and a bad date', () => {
    for (const fields of [
      { ...newCase.fields, title: 'Glemte speilkontroll' },
      { ...newCase.fields, reference: 'AVV-12' },
      { ...newCase.fields, caseType: 'meeting', reference: 'MØT-1' },
      { ...newCase.fields, dueOn: '28.10.2026' },
      { ...newCase.fields, slug: 'Not A Slug' },
    ]) {
      expect(
        sendEmailPayloadSchema.safeParse({ ...newCase, fields }).success,
      ).toBe(false)
    }
  })
})

describe('queueEmail (AC-1)', () => {
  it('inserts the first state row, then queues through app_queue_send_email, in one transaction', async () => {
    const { db, transaction, values, execute } = fakeDb()

    await queueEmail(db, { ...payload, userId: 'u-1' })

    expect(transaction).toHaveBeenCalledOnce()
    expect(values).toHaveBeenCalledWith({
      id: payload.deliveryId,
      template: 'password_reset',
      userId: 'u-1',
      schoolId: null,
    })
    expect(execute).toHaveBeenCalledOnce()
    const { sql, params } = sentQuery(execute)
    expect(sql).toMatch(/^select app_queue_send_email\(\$1::json\)$/)
    expect(JSON.parse(String(params[0]))).toEqual(payload)
  })

  it('puts only the delivery id, the address, the template and its fields in the job', async () => {
    const { db, execute } = fakeDb()

    await queueEmail(db, {
      ...payload,
      userId: 'u-1',
      schoolId: 's-1',
      name: 'Ola Nordmann',
    } as SendEmailPayload)

    const { params } = sentQuery(execute)
    expect(Object.keys(JSON.parse(String(params[0]))).sort()).toEqual([
      'deliveryId',
      'fields',
      'template',
      'to',
    ])
  })

  it('throws on a bad payload and never reaches the database', async () => {
    const { db, transaction } = fakeDb()

    await expect(
      queueEmail(db, { ...payload, fields: { link: 'javascript:alert(1)' } }),
    ).rejects.toThrow()
    expect(transaction).not.toHaveBeenCalled()
  })
})
