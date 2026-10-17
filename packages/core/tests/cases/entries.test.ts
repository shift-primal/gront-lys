import { describe, expect, it } from 'vitest'
import type { CaseEvent } from '../../src/cases/case.ts'
import { chainRootOf, entryChains } from '../../src/cases/entries.ts'

const caseId = '0199a1b2-0000-7000-8000-000000000100'
const leaderId = '0199a1b2-0000-7000-8000-00000000000a'

function entry(
  id: string,
  at: string,
  overrides: Partial<CaseEvent> = {},
): CaseEvent {
  return {
    id,
    caseId,
    createdAt: new Date(at),
    kind: 'entry_added',
    actor: { kind: 'member', memberId: leaderId },
    sectionKey: 'decisions',
    reason: undefined,
    body: { content: { text: id } },
    correctsEventId: undefined,
    redaction: undefined,
    ...overrides,
  }
}

const a = '0199a1b2-0000-7000-8000-0000000000a1'
const b = '0199a1b2-0000-7000-8000-0000000000b1'
const a2 = '0199a1b2-0000-7000-8000-0000000000a2'
const a3 = '0199a1b2-0000-7000-8000-0000000000a3'
const a4 = '0199a1b2-0000-7000-8000-0000000000a4'

describe('entry chains (spec 0003; spec 0020, AC-8)', () => {
  it('groups each entry with its corrections under the root, the latest by time as the current state', () => {
    const entries = [
      entry(a, '2026-10-03T10:00:00Z'),
      entry(b, '2026-10-03T10:01:00Z'),
      entry(a2, '2026-10-03T10:02:00Z', { correctsEventId: a }),
      entry(a3, '2026-10-03T10:03:00Z', { correctsEventId: a2 }),
    ]
    const chains = entryChains(entries, 'decisions')
    expect(chains.map((c) => c.rootId)).toEqual([a, b])
    expect(chains[0]?.entries.map((e) => e.id)).toEqual([a, a2, a3])
    expect(chains[0]?.current.id).toBe(a3)
    expect(chains[1]?.current.id).toBe(b)
  })

  it('takes the later of two corrections that fork from the same entry, whatever order they load in', () => {
    const entries = [
      entry(a4, '2026-10-03T10:05:00Z', { correctsEventId: a }),
      entry(a, '2026-10-03T10:00:00Z'),
      entry(a2, '2026-10-03T10:02:00Z', { correctsEventId: a }),
    ]
    const [chain] = entryChains(entries, 'decisions')
    expect(chain?.rootId).toBe(a)
    expect(chain?.current.id).toBe(a4)
  })

  it('orders entries written at the same time by id', () => {
    const at = '2026-10-03T10:00:00Z'
    const [chain] = entryChains(
      [
        entry(a, at),
        entry(a3, at, { correctsEventId: a }),
        entry(a2, at, { correctsEventId: a }),
      ],
      'decisions',
    )
    expect(chain?.current.id).toBe(a3)
  })

  it('keeps a redacted latest entry as the current state', () => {
    const redaction = {
      at: new Date('2026-10-03T11:00:00Z'),
      byMemberId: leaderId,
      reason: 'Feil person',
    }
    const [chain] = entryChains(
      [
        entry(a, '2026-10-03T10:00:00Z'),
        entry(a2, '2026-10-03T10:02:00Z', { correctsEventId: a, redaction }),
      ],
      'decisions',
    )
    expect(chain?.current.id).toBe(a2)
    expect(chain?.current.redaction).toEqual(redaction)
  })

  it('reads only the section asked for, and only entries', () => {
    const entries = [
      entry(a, '2026-10-03T10:00:00Z'),
      entry(b, '2026-10-03T10:01:00Z', { sectionKey: 'facts' }),
      entry(a2, '2026-10-03T10:02:00Z', {
        kind: 'minutes_read',
        sectionKey: 'minutes',
      }),
    ]
    expect(entryChains(entries, 'decisions').map((c) => c.rootId)).toEqual([a])
  })

  it('names the root of any entry of the chain, and none for an id outside the section', () => {
    const entries = [
      entry(a, '2026-10-03T10:00:00Z'),
      entry(a2, '2026-10-03T10:02:00Z', { correctsEventId: a }),
      entry(a3, '2026-10-03T10:03:00Z', { correctsEventId: a2 }),
      entry(b, '2026-10-03T10:01:00Z', { sectionKey: 'facts' }),
    ]
    expect(chainRootOf(entries, 'decisions', a3)).toBe(a)
    expect(chainRootOf(entries, 'decisions', a)).toBe(a)
    expect(chainRootOf(entries, 'decisions', b)).toBeUndefined()
    expect(chainRootOf(entries, 'decisions', a4)).toBeUndefined()
  })

  it('ends the walk on a pointer out of the section or a loop', () => {
    const outside = entry(a2, '2026-10-03T10:02:00Z', { correctsEventId: b })
    expect(chainRootOf([outside], 'decisions', a2)).toBe(a2)
    const loop = [
      entry(a, '2026-10-03T10:00:00Z', { correctsEventId: a2 }),
      entry(a2, '2026-10-03T10:02:00Z', { correctsEventId: a }),
    ]
    expect(chainRootOf(loop, 'decisions', a2)).toBeDefined()
  })
})
