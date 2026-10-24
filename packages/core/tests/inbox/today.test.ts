import { describe, expect, it } from 'vitest'
import type {
  InboxBadge,
  InboxGroup,
  InboxItem,
} from '../../src/inbox/items.ts'
import {
  nesteCount,
  splitToday,
  type TodayPlan,
  todayStatus,
} from '../../src/inbox/today.ts'

// Noon on 22 October 2026 in Oslo.
const now = new Date('2026-10-22T10:00:00Z')

const badges: Record<InboxGroup, InboxBadge> = {
  forfalt: { kind: 'overdue', tone: 'danger', days: 2 },
  snart: {
    kind: 'due',
    tone: 'warning',
    dueOn: '2026-10-24',
    today: false,
    days: 2,
  },
  kontroll: { kind: 'for_control', tone: 'info' },
  referat: { kind: 'confirm_minutes', tone: 'warning' },
  skriv: { kind: 'write', tone: 'warning' },
  venter: { kind: 'new', tone: 'info' },
  invitert: { kind: 'invited', tone: 'info' },
  planlagt: { kind: 'handling', tone: 'neutral' },
}

let next = 1
function item(group: InboxGroup, extra: Partial<InboxItem> = {}): InboxItem {
  const n = next++
  return {
    caseId: `case-${n}`,
    reference: `AVV-${n}`,
    kind: 'deviation',
    title: `Sak ${n}`,
    stage: 'in_progress',
    group,
    badge: badges[group],
    // The row's countdown reads the due date, so an overdue badge has one in the past.
    ...(group === 'forfalt' ? { dueOn: '2026-10-20' } : {}),
    ...(group === 'snart' ? { dueOn: '2026-10-24' } : {}),
    reason: { kind: 'handling', at: now, step: 'handling' },
    action: 'behandle',
    ...extra,
  }
}

describe('splitToday', () => {
  it('puts the groups that ask now in Neste and the planned and invited in Senere', () => {
    const items = [
      item('forfalt'),
      item('snart'),
      item('kontroll'),
      item('referat'),
      item('skriv'),
      item('venter'),
      item('invitert', { dueOn: '2026-10-30' }),
      item('planlagt'),
    ]
    const { neste, senere, laterCount } = splitToday(items, undefined, now)
    expect(
      neste.map((r) => (r.kind === 'case' ? r.item.group : 'plan')),
    ).toEqual(['forfalt', 'snart', 'kontroll', 'referat', 'skriv', 'venter'])
    expect(senere.map((i) => i.group)).toEqual(['invitert', 'planlagt'])
    expect(laterCount).toBe(0)
  })

  it('keeps Senere to the next 30 Oslo days, earliest first, undated last, and counts the rest', () => {
    const undated = item('planlagt')
    const in30 = item('planlagt', { dueOn: '2026-11-21' })
    const in31 = item('invitert', { dueOn: '2026-11-22' })
    const soon = item('invitert', { dueOn: '2026-10-25' })
    const { senere, laterCount } = splitToday(
      [undated, in30, in31, soon],
      undefined,
      now,
    )
    expect(senere).toEqual([soon, in30, undated])
    expect(laterCount).toBe(1)
  })

  it('shows an undated case in handling in Senere', () => {
    const handling = item('planlagt', { dueOn: undefined })
    expect(splitToday([handling], undefined, now).senere).toEqual([handling])
  })

  it('places an overdue plan row after the overdue cases, and a confirm row last', () => {
    const late = item('forfalt')
    const waiting = item('venter')
    const overdue: TodayPlan = { kind: 'overdue', count: 3, year: 2026 }
    const confirm: TodayPlan = { kind: 'confirm', count: 2, year: 2026 }
    expect(splitToday([late, waiting], overdue, now).neste).toEqual([
      { kind: 'case', item: late },
      { kind: 'plan', plan: overdue },
      { kind: 'case', item: waiting },
    ])
    expect(splitToday([late, waiting], confirm, now).neste).toEqual([
      { kind: 'case', item: late },
      { kind: 'case', item: waiting },
      { kind: 'plan', plan: confirm },
    ])
  })

  it('leaves the plan row out at zero', () => {
    const plan: TodayPlan = { kind: 'overdue', count: 0, year: undefined }
    expect(splitToday([], plan, now).neste).toEqual([])
  })

  it('counts for the nav exactly the cases it lists in Neste', () => {
    const items = [
      item('forfalt'),
      item('venter'),
      item('planlagt'),
      item('invitert'),
    ]
    const { neste } = splitToday(items, undefined, now)
    expect(nesteCount(items)).toBe(neste.length)
  })

  it('counts the plan row for the nav as Neste lists it, and not at zero', () => {
    const items = [item('forfalt'), item('planlagt')]
    for (const plan of [
      { kind: 'overdue', count: 2, year: 2026 },
      { kind: 'confirm', count: 1, year: 2026 },
      { kind: 'overdue', count: 0, year: undefined },
    ] as const satisfies readonly TodayPlan[]) {
      const { neste } = splitToday(items, plan, now)
      expect(nesteCount(items, plan)).toBe(neste.length)
    }
  })
})

describe('todayStatus', () => {
  it('is I orden with nothing waiting and no readiness gap', () => {
    expect(
      todayStatus({ neste: [], now, readiness: { red: 0, yellow: 0 } }),
    ).toEqual({
      tone: 'ok',
      overdue: 0,
      soon: 0,
      waiting: 0,
      gapsRed: 0,
      gapsYellow: 0,
    })
  })

  it('counts each row once: overdue, due soon, and the rest as waiting', () => {
    const { neste } = splitToday(
      [
        item('forfalt'),
        item('snart'),
        item('snart'),
        item('kontroll'),
        item('venter'),
      ],
      undefined,
      now,
    )
    expect(todayStatus({ neste, now, readiness: undefined })).toMatchObject({
      tone: 'danger',
      overdue: 1,
      soon: 2,
      waiting: 2,
    })
  })

  it('counts overdue only what the row shows as late: a held hospitering reads as its date', () => {
    const held = item('forfalt', {
      kind: 'hospitering',
      reference: 'HOS-1',
      stage: 'in_progress',
    })
    const notHeld = item('forfalt', { kind: 'hospitering', stage: 'new' })
    const { neste } = splitToday([held, notHeld], undefined, now)
    expect(todayStatus({ neste, now, readiness: undefined })).toMatchObject({
      overdue: 1,
      waiting: 1,
    })
  })

  it('never counts a backfilled TEA case as overdue', () => {
    const backfill = item('venter', {
      badge: { kind: 'backfill', tone: 'neutral' },
    })
    const { neste } = splitToday([backfill], undefined, now)
    expect(todayStatus({ neste, now, readiness: undefined })).toMatchObject({
      tone: 'ok',
      overdue: 0,
      waiting: 1,
    })
  })

  it('counts the plan row by its count, overdue lines as overdue and confirms as waiting', () => {
    const overdue = splitToday(
      [],
      { kind: 'overdue', count: 3, year: 2026 },
      now,
    )
    expect(
      todayStatus({ neste: overdue.neste, now, readiness: undefined }),
    ).toMatchObject({
      tone: 'danger',
      overdue: 3,
    })
    const confirm = splitToday(
      [],
      { kind: 'confirm', count: 2, year: 2026 },
      now,
    )
    expect(
      todayStatus({ neste: confirm.neste, now, readiness: undefined }),
    ).toMatchObject({
      tone: 'ok',
      waiting: 2,
    })
  })

  it('takes the worst of the deadlines and the readiness gaps', () => {
    expect(
      todayStatus({ neste: [], now, readiness: { red: 1, yellow: 0 } }).tone,
    ).toBe('danger')
    expect(
      todayStatus({ neste: [], now, readiness: { red: 0, yellow: 2 } }).tone,
    ).toBe('warning')
    const { neste } = splitToday([item('snart')], undefined, now)
    expect(
      todayStatus({ neste, now, readiness: { red: 0, yellow: 0 } }).tone,
    ).toBe('warning')
  })

  it('uses the items alone when readiness failed or the role has none', () => {
    expect(todayStatus({ neste: [], now, readiness: undefined }).tone).toBe(
      'ok',
    )
  })
})
