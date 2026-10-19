import { describe, expect, it } from 'vitest'
import {
  type AuditCursor,
  decodeAccountEventCursor,
  decodeAuditCursor,
  encodeAccountEventCursor,
  encodeAuditCursor,
} from '../../src/audit/cursor.ts'

const cursor: AuditCursor = {
  direction: 'older',
  at: '2026-10-18T21:06:13.148123Z',
  source: 'm',
  id: '0199f0a2-1b2c-7d3e-8f40-123456789abc',
}

describe('audit cursor', () => {
  it('round trips, microseconds included', () => {
    const text = encodeAuditCursor(cursor)
    expect(text).toBe(
      'o_2026-10-18T21:06:13.148123Z_m_0199f0a2-1b2c-7d3e-8f40-123456789abc',
    )
    expect(decodeAuditCursor(text)).toEqual(cursor)
    expect(
      decodeAuditCursor(encodeAuditCursor({ ...cursor, direction: 'newer' })),
    ).toEqual({ ...cursor, direction: 'newer' })
  })

  it.each([
    '',
    'x_2026-10-18T21:06:13.148123Z_m_0199f0a2-1b2c-7d3e-8f40-123456789abc',
    'o_2026-10-18T21:06:13.148Z_m_0199f0a2-1b2c-7d3e-8f40-123456789abc',
    'o_2026-13-45T21:06:13.148123Z_m_0199f0a2-1b2c-7d3e-8f40-123456789abc',
    'o_2026-10-18T21:06:13.148123Z_q_0199f0a2-1b2c-7d3e-8f40-123456789abc',
    'o_2026-10-18T21:06:13.148123Z_m_not-a-uuid',
    'o_2026-10-18T21:06:13.148123Z_m_0199f0a2-1b2c-7d3e-8f40-123456789abc_x',
  ])('ignores %j', (text) => {
    expect(decodeAuditCursor(text)).toBeUndefined()
  })
})

// AC-11.
describe('account event cursor', () => {
  const at = '2026-10-18T21:06:13.148123Z'
  const id = '0199f0a2-1b2c-7d3e-8f40-123456789abc'

  it('round trips, microseconds included', () => {
    expect(
      decodeAccountEventCursor(encodeAccountEventCursor({ at, id })),
    ).toEqual({ at, id })
  })

  it.each([
    '',
    `${at}`,
    `${at}_not-a-uuid`,
    `${at}_${id}_x`,
    `2026-10-18_${id}`,
  ])('ignores %j', (text) => {
    expect(decodeAccountEventCursor(text)).toBeUndefined()
  })
})
