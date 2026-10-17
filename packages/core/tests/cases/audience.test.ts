import { describe, expect, it } from 'vitest'
import {
  addEntry,
  type CaseContext,
  type CaseEvent,
  type CaseRow,
  type CaseState,
  changeAudience,
  createCase,
  shareEntry,
} from '../../src/cases/case.ts'

const now = new Date('2026-09-30T10:00:00Z')
const leader = '0199a1b2-0000-7000-8000-00000000000a'
const teacher = '0199a1b2-0000-7000-8000-00000000000b'
const caseId = '0199a1b2-0000-7000-8000-000000000100'
const entryId = '0199a1b2-0000-7000-8000-000000000200'
const ctx: CaseContext = { now, actor: { kind: 'member', memberId: leader } }

function state(extra: Partial<CaseRow> = {}): CaseState {
  return {
    case: {
      id: caseId,
      type: 'deviation',
      number: 1,
      title: 'Glemte speilkontroll',
      stage: 'in_progress',
      step: 'handling',
      severity: undefined,
      ownerMemberId: leader,
      classCode: undefined,
      dueOn: undefined,
      category: undefined,
      closedAt: undefined,
      audience: 'standard',
      version: 3,
      ...extra,
    },
    area: undefined,
    sections: [],
    people: [{ memberId: teacher, role: 'reporter' }],
  }
}

const closed = state({ stage: 'closed', step: 'closed', closedAt: now })

const entry: Pick<
  CaseEvent,
  'id' | 'caseId' | 'kind' | 'sectionKey' | 'redaction'
> = {
  id: entryId,
  caseId,
  kind: 'entry_added',
  sectionKey: 'facts',
  redaction: undefined,
}

describe('createCase with an audience (spec 0004, AC-8)', () => {
  const base = {
    id: caseId,
    type: 'deviation',
    title: 'Ny sak',
    category: 'near_miss',
    activeLeaderId: leader,
  }

  it('uses the type’s default audience and records it on the created event', () => {
    const change = createCase(base, ctx)
    expect(change.ok && change.value.insert?.audience).toBe('standard')
    expect(change.ok && change.value.events[0]?.body).toMatchObject({
      audience: 'standard',
    })
  })

  it('takes the audience the input picks', () => {
    const change = createCase({ ...base, audience: 'restricted' }, ctx)
    expect(change.ok && change.value.insert?.audience).toBe('restricted')
  })
})

describe('changeAudience (AC-9)', () => {
  it('writes audience_changed with from and to and the version check', () => {
    expect(
      changeAudience(state(), { expectedVersion: 3, audience: 'team' }, ctx),
    ).toEqual({
      ok: true,
      value: {
        patch: { expectedVersion: 3, values: { audience: 'team' } },
        events: [
          {
            kind: 'audience_changed',
            actor: ctx.actor,
            body: { from: 'standard', to: 'team' },
          },
        ],
      },
    })
  })

  it('gives an empty change for the same audience', () => {
    expect(
      changeAudience(
        state(),
        { expectedVersion: 3, audience: 'standard' },
        ctx,
      ),
    ).toEqual({ ok: true, value: { events: [] } })
  })

  it('also works on a closed case', () => {
    const change = changeAudience(
      closed,
      { expectedVersion: 3, audience: 'restricted' },
      ctx,
    )
    expect(change.ok).toBe(true)
  })
})

describe('shareEntry (AC-12)', () => {
  const share = (
    s: CaseState,
    input: Partial<Parameters<typeof shareEntry>[1]> = {},
  ) =>
    shareEntry(
      s,
      { key: 'facts', entry, shared: true, isShared: false, ...input },
      ctx,
    )

  it('writes entry_shared or entry_unshared with the entry id', () => {
    expect(share(state())).toEqual({
      ok: true,
      value: {
        events: [
          {
            kind: 'entry_shared',
            actor: ctx.actor,
            sectionKey: 'facts',
            body: { entryEventId: entryId },
          },
        ],
      },
    })
    const unshare = share(state(), { shared: false, isShared: true })
    expect(unshare.ok && unshare.value.events[0]?.kind).toBe('entry_unshared')
  })

  it('gives an empty change when the entry is already in that state', () => {
    expect(share(state(), { isShared: true })).toEqual({
      ok: true,
      value: { events: [] },
    })
    expect(share(state(), { shared: false })).toEqual({
      ok: true,
      value: { events: [] },
    })
  })

  it('refuses a target that is not an unredacted entry of that section of that case', () => {
    const invalid = { ok: false, error: 'invalid_share' }
    expect(share(state(), { entry: undefined })).toEqual(invalid)
    expect(share(state(), { entry: { ...entry, kind: 'note_added' } })).toEqual(
      invalid,
    )
    expect(
      share(state(), {
        entry: {
          ...entry,
          redaction: { at: now, byMemberId: leader, reason: 'x' },
        },
      }),
    ).toEqual(invalid)
    expect(share(state(), { entry: { ...entry, caseId: entryId } })).toEqual(
      invalid,
    )
  })

  it('refuses a section that does not share, and an unknown one', () => {
    expect(share(state(), { key: 'description' })).toEqual({
      ok: false,
      error: 'not_shareable',
    })
    expect(share(state(), { key: 'nope' })).toEqual({
      ok: false,
      error: 'unknown_section',
    })
  })

  it('also works on a closed case', () => {
    expect(share(closed).ok).toBe(true)
  })
})

describe('addEntry with share (AC-12)', () => {
  it('writes the entry and its share in one change', () => {
    const change = addEntry(
      state(),
      { id: entryId, key: 'facts', content: { text: 'Fakta' }, share: true },
      ctx,
    )
    expect(change.ok && change.value.events.map((e) => e.kind)).toEqual([
      'entry_added',
      'entry_shared',
    ])
    expect(change.ok && change.value.events[1]?.body).toEqual({
      entryEventId: entryId,
    })
  })
})
