import { describe, expect, it } from 'vitest'
import {
  caseEventBodySchema,
  caseText,
  isFrozen,
} from '../../src/cases/values.ts'

const member = '0199a1b2-0000-7000-8000-00000000000a'

describe('caseText', () => {
  const text = caseText(5)

  it('trims, then refuses blank and too long text', () => {
    expect(text.parse('  hei ')).toBe('hei')
    expect(text.safeParse('   ').success).toBe(false)
    expect(text.safeParse('sekser').success).toBe(false)
  })

  it('refuses a NUL character, which jsonb and text cannot store', () => {
    expect(text.safeParse('a\u0000b').success).toBe(false)
  })
})

describe('isFrozen (AC-6)', () => {
  it('freezes closed and cancelled only', () => {
    expect(
      (['new', 'in_progress', 'closed', 'cancelled'] as const).map(isFrozen),
    ).toEqual([false, false, true, true])
  })
})

describe('caseEventBodySchema', () => {
  it.each([
    ['created', { title: 'Sak', step: 'reported', ownerMemberId: member }],
    ['closed', { from: 'handling', to: 'closed' }],
    ['due_set', { to: '2026-10-05' }],
    ['due_changed', { from: '2026-10-05', to: undefined }],
    ['owner_changed', { from: member, to: member }],
    ['note_added', { text: 'Notat' }],
    ['entry_added', { content: { text: 'Fakta' } }],
    ['person_removed', { memberId: member, role: 'affected' }],
  ])('accepts a well formed %s body', (kind, body) => {
    expect(caseEventBodySchema.safeParse({ kind, body }).success).toBe(true)
  })

  it.each([
    ['a note with an extra key', 'note_added', { text: 'x', name: 'Ola' }],
    ['a due date that is not a date', 'due_set', { to: '5. oktober' }],
    ['an owner that is not a uuid', 'owner_changed', { from: 'a', to: 'b' }],
    [
      'a person in an unknown role',
      'person_added',
      { memberId: member, role: 'boss' },
    ],
    [
      'a created body without an owner',
      'created',
      { title: 'x', step: 'reported' },
    ],
    ['an unknown kind', 'deleted', {}],
  ])('refuses %s', (_label, kind, body) => {
    expect(caseEventBodySchema.safeParse({ kind, body }).success).toBe(false)
  })
})
