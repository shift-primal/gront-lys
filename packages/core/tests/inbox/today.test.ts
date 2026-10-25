import { describe, expect, it } from 'vitest'
import type {
  InboxBadge,
  InboxGroup,
  InboxItem,
} from '../../src/inbox/items.ts'
import {
  laterDue,
  nesteCount,
  splitToday,
  type TodayGap,
  type TodayLater,
  type TodayLaterRow,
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

const caseRow = (i: InboxItem): TodayLaterRow => ({ kind: 'case', item: i })
const groupOf = (row: TodayLaterRow) =>
  row.kind === 'case' ? row.item.group : row.kind

const gap = (key: string, subject: TodayGap['subject'], leader = false) =>
  ({ key, subject, leader }) as const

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
    expect(senere.map(groupOf)).toEqual(['invitert', 'planlagt'])
    expect(laterCount).toBe(0)
  })

  it('keeps Senere to the next 90 Oslo days, earliest first, undated last, and counts the rest', () => {
    const undated = item('planlagt')
    const in90 = item('planlagt', { dueOn: '2027-01-20' })
    const in91 = item('invitert', { dueOn: '2027-01-21' })
    const soon = item('invitert', { dueOn: '2026-10-25' })
    const { senere, laterCount } = splitToday(
      [undated, in90, in91, soon],
      undefined,
      now,
    )
    expect(senere).toEqual([soon, in90, undated].map(caseRow))
    expect(laterCount).toBe(1)
  })

  it('shows an undated case in handling in Senere', () => {
    const handling = item('planlagt', { dueOn: undefined })
    expect(splitToday([handling], undefined, now).senere).toEqual([
      caseRow(handling),
    ])
  })

  it('places an overdue plan row after the overdue cases, and a confirm row last', () => {
    const late = item('forfalt')
    const waiting = item('venter')
    const overdue: TodayPlan = { kind: 'overdue', count: 3, year: 2026 }
    const confirm: TodayPlan = { kind: 'confirm', count: 2, year: 2026 }
    expect(splitToday([late, waiting], { plan: overdue }, now).neste).toEqual([
      { kind: 'case', item: late },
      { kind: 'plan', plan: overdue },
      { kind: 'case', item: waiting },
    ])
    expect(splitToday([late, waiting], { plan: confirm }, now).neste).toEqual([
      { kind: 'case', item: late },
      { kind: 'case', item: waiting },
      { kind: 'plan', plan: confirm },
    ])
  })

  it('leaves the plan row out at zero', () => {
    const plan: TodayPlan = { kind: 'overdue', count: 0, year: undefined }
    expect(splitToday([], { plan }, now).neste).toEqual([])
  })

  it('counts for the nav exactly the cases it lists in Neste', () => {
    const items = [
      item('forfalt'),
      item('venter'),
      item('planlagt'),
      item('invitert'),
    ]
    const { neste } = splitToday(items, undefined, now)
    expect(nesteCount(items, undefined, now)).toBe(neste.length)
  })

  it('counts the plan row for the nav as Neste lists it, and not at zero', () => {
    const items = [item('forfalt'), item('planlagt')]
    for (const plan of [
      { kind: 'overdue', count: 2, year: 2026 },
      { kind: 'confirm', count: 1, year: 2026 },
      { kind: 'overdue', count: 0, year: undefined },
    ] as const satisfies readonly TodayPlan[]) {
      const { neste } = splitToday(items, { plan }, now)
      expect(nesteCount(items, { plan }, now)).toBe(neste.length)
    }
  })
})

describe('splitToday with readiness gaps, a missing plan and dated rows (spec 0034)', () => {
  it('ranks red classes, then the leader, then other people, then overdue TEA, then other overdue cases (AC-2)', () => {
    const late = item('forfalt')
    const lateTea = item('forfalt', { kind: 'tea_deviation' })
    const waiting = item('venter')
    const gaps = [
      gap('person:a', 'person'),
      gap('class:B', 'class'),
      gap('person:leader', 'person', true),
    ]
    const overdue: TodayPlan = { kind: 'overdue', count: 1, year: 2026 }
    const { neste } = splitToday(
      [late, waiting, lateTea],
      { gaps, plan: overdue },
      now,
    )
    expect(
      neste.map((r) =>
        r.kind === 'gap'
          ? r.gap.key
          : r.kind === 'case'
            ? r.item.caseId
            : r.kind,
      ),
    ).toEqual([
      'class:B',
      'person:leader',
      'person:a',
      lateTea.caseId,
      late.caseId,
      'plan',
      waiting.caseId,
    ])
  })

  it('keeps a missing plan in Senere through its grace day, then puts it in Neste after the overdue rows (AC-3)', () => {
    const missingPlan = { year: 2026, graceOn: '2026-10-22' }
    const late = item('forfalt')
    const waiting = item('venter')
    const onGrace = splitToday([late, waiting], { missingPlan }, now)
    expect(onGrace.neste.map((r) => r.kind)).toEqual(['case', 'case'])
    expect(onGrace.senere).toEqual([
      { kind: 'missing_plan', missing: missingPlan },
    ])
    const dayAfter = new Date('2026-10-23T10:00:00Z')
    const after = splitToday([late, waiting], { missingPlan }, dayAfter)
    expect(after.neste).toEqual([
      { kind: 'case', item: late },
      { kind: 'missing_plan', missing: missingPlan },
      { kind: 'case', item: waiting },
    ])
    expect(after.senere).toEqual([])
  })

  it('mixes dated rows with the cases in Senere by date, keeps `always` rows past the window, and never counts them as further out (AC-4, AC-5)', () => {
    const soon = item('planlagt', { dueOn: '2026-11-02' })
    const undated = item('planlagt')
    const later: TodayLater[] = [
      { key: 'month:2026-11-30', dueOn: '2026-11-30' },
      { key: 'lock', dueOn: '2026-10-31' },
      { key: 'far', dueOn: '2027-06-01' },
      { key: 'health:a', dueOn: '2027-04-01', always: true },
    ]
    const { senere, laterCount } = splitToday([undated, soon], { later }, now)
    expect(
      senere.map((r) =>
        r.kind === 'dated'
          ? r.row.key
          : r.kind === 'case'
            ? r.item.caseId
            : r.kind,
      ),
    ).toEqual([
      'lock',
      soon.caseId,
      'month:2026-11-30',
      'health:a',
      undated.caseId,
    ])
    expect(laterCount).toBe(0)
  })

  it('gives each Senere row its date', () => {
    const missing = { year: 2027, graceOn: '2027-01-31' }
    expect(laterDue({ kind: 'missing_plan', missing })).toBe('2027-01-31')
    expect(
      laterDue({ kind: 'dated', row: { key: 'x', dueOn: '2026-12-01' } }),
    ).toBe('2026-12-01')
    expect(laterDue(caseRow(item('planlagt')))).toBeUndefined()
  })

  it('counts for the nav exactly what Neste lists, gaps and a due missing plan included (AC-6)', () => {
    const items = [item('forfalt'), item('planlagt'), item('venter')]
    const gaps = [gap('class:B', 'class'), gap('person:a', 'person')]
    const missingPlan = { year: 2026, graceOn: '2026-01-31' }
    const plan: TodayPlan = { kind: 'confirm', count: 1, year: 2026 }
    for (const extras of [
      { gaps },
      { missingPlan },
      { missingPlan: { year: 2026, graceOn: '2026-12-31' } },
      { gaps, missingPlan, plan },
    ]) {
      const { neste } = splitToday(items, extras, now)
      expect(nesteCount(items, extras, now)).toBe(neste.length)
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
      { plan: { kind: 'overdue', count: 3, year: 2026 } },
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
      { plan: { kind: 'confirm', count: 2, year: 2026 } },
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

  it('counts a red gap row under none of the three, and a due missing plan as soon (AC-3, AC-7)', () => {
    const { neste } = splitToday(
      [],
      {
        gaps: [gap('class:B', 'class')],
        missingPlan: { year: 2026, graceOn: '2026-01-31' },
      },
      now,
    )
    expect(
      todayStatus({ neste, now, readiness: { red: 1, yellow: 0 } }),
    ).toMatchObject({ tone: 'danger', overdue: 0, soon: 1, waiting: 0 })
  })
})

describe('the viewer’s own approval rows (issue 238)', () => {
  const own = (key: string, overdue: boolean) =>
    ({ key, subject: 'own', leader: false, overdue }) as const

  it('puts them first in Neste and counts them for the nav', () => {
    const late = item('forfalt')
    const extras = { gaps: [own('own:mc', false)] }
    const { neste } = splitToday([late], extras, now)
    expect(neste.map((r) => (r.kind === 'gap' ? r.gap.key : r.kind))).toEqual([
      'own:mc',
      'case',
    ])
    expect(nesteCount([late], extras, now)).toBe(2)
  })

  it('counts a due part as soon and a missing one as overdue, with no readiness counts', () => {
    const { neste } = splitToday(
      [],
      { gaps: [own('own:mc', false), own('own:general', true)] },
      now,
    )
    expect(todayStatus({ neste, now, readiness: undefined })).toMatchObject({
      tone: 'danger',
      overdue: 1,
      soon: 1,
      waiting: 0,
    })
  })
})
