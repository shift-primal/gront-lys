import { describe, expect, it } from 'vitest'
import {
  decodeDraft,
  draftKey,
  draftMaxAgeMs,
  encodeDraft,
  isExpired,
  savedAtOf,
} from '../../../src/features/drafts/draft.ts'

const now = Date.UTC(2026, 9, 25, 12)
const defaults = { title: '', note: '', done: false, due: undefined }

// Spec 0040, AC-1, AC-6, AC-7: a draft round trips with its base, lays over the form's defaults
// field by field, and is dropped when old, broken or from another form.
describe('drafts', () => {
  it('keys a draft by member and form', () => {
    expect(draftKey('m1', 'case:c1:conclusion')).toBe(
      'gl_draft:m1:case:c1:conclusion',
    )
  })

  it('round trips values and base', () => {
    const raw = encodeDraft(
      { title: 'Ny tittel', note: 'Notat', done: true, due: '2026-11-01' },
      { version: 3, seenEventId: 'e1' },
      now,
    )
    expect(decodeDraft(raw, defaults, now + 1000)).toEqual({
      savedAt: now,
      values: {
        title: 'Ny tittel',
        note: 'Notat',
        done: true,
        due: '2026-11-01',
      },
      base: { version: 3, seenEventId: 'e1' },
      hasBase: true,
    })
    expect(savedAtOf(raw)).toBe(now)
  })

  it('keeps "typed against nothing" apart from an old draft with no base', () => {
    const none = decodeDraft(
      encodeDraft({ title: 'x' }, undefined, now),
      defaults,
      now,
    )
    expect(none).toMatchObject({ base: undefined, hasBase: true })
    const old = JSON.stringify({ v: 1, savedAt: now, values: { title: 'x' } })
    expect(decodeDraft(old, defaults, now)).toMatchObject({
      base: undefined,
      hasBase: false,
    })
  })

  it('keeps the default where the draft has another shape or no field', () => {
    const raw = encodeDraft(
      { title: 42, note: 'Notat', extra: 'x' },
      undefined,
      now,
    )
    expect(decodeDraft(raw, defaults, now)?.values).toEqual({
      ...defaults,
      note: 'Notat',
    })
  })

  it('drops a draft that matches no field', () => {
    const raw = encodeDraft({ other: 'x', title: [] }, undefined, now)
    expect(decodeDraft(raw, defaults, now)).toBeUndefined()
  })

  it('drops bad JSON, another version and non drafts', () => {
    expect(decodeDraft('{', defaults, now)).toBeUndefined()
    expect(decodeDraft(null, defaults, now)).toBeUndefined()
    expect(
      decodeDraft(
        JSON.stringify({ v: 2, savedAt: now, values: { title: 'x' } }),
        defaults,
        now,
      ),
    ).toBeUndefined()
    expect(decodeDraft('"text"', defaults, now)).toBeUndefined()
    expect(savedAtOf('{')).toBeUndefined()
    expect(savedAtOf(JSON.stringify({ v: 1 }))).toBeUndefined()
  })

  it('expires after 24 hours, and a draft from far in the future', () => {
    expect(isExpired(now, now + draftMaxAgeMs)).toBe(false)
    expect(isExpired(now, now + draftMaxAgeMs + 1)).toBe(true)
    expect(isExpired(now + draftMaxAgeMs + 1, now)).toBe(true)
    const raw = encodeDraft({ title: 'x' }, undefined, now)
    expect(decodeDraft(raw, defaults, now + draftMaxAgeMs + 1)).toBeUndefined()
  })
})
