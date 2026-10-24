import { describe, expect, it } from 'vitest'
import {
  caseBadge,
  type InboxCase,
  type InboxViewer,
  inboxGroups,
  inboxItems,
  picksCase,
  receiptsSince,
} from '../../src/inbox/items.ts'

const leaderId = '0199a1b2-0000-7000-8000-00000000000a'
const teacherId = '0199a1b2-0000-7000-8000-00000000000b'
const otherId = '0199a1b2-0000-7000-8000-00000000000c'
const deputyId = '0199a1b2-0000-7000-8000-00000000000d'

const leader: InboxViewer = {
  memberId: leaderId,
  role: 'faglig_leder',
  deputyAreas: [],
}
const teacher: InboxViewer = {
  memberId: teacherId,
  role: 'teacher',
  deputyAreas: [],
}
const deputy: InboxViewer = {
  memberId: deputyId,
  role: 'deputy_lead',
  deputyAreas: ['mc'],
}

// Saturday 3 October 2026, 12:00 in Oslo.
const now = new Date('2026-10-03T10:00:00Z')

let n = 0
function open(extra: Partial<InboxCase> = {}): InboxCase {
  n += 1
  return {
    id: `0199a1b2-0000-7000-8000-${String(n).padStart(12, '0')}`,
    type: 'deviation',
    number: n,
    title: `Sak ${n}`,
    stage: 'new',
    step: 'reported',
    audience: 'standard',
    ownerMemberId: leaderId,
    reporterMemberId: teacherId,
    reporterName: 'Tor Eriksen',
    createdAt: new Date('2026-10-02T08:00:00Z'),
    stepChangedAt: new Date('2026-10-02T08:00:00Z'),
    viewerRoles: [],
    ...extra,
  }
}

const handling = { stage: 'in_progress', step: 'handling' } as const

describe('inboxItems picks (spec 0007, AC-3)', () => {
  it('takes every open case the viewer owns, and nothing closed or cancelled', () => {
    const mine = open()
    const inHandling = open(handling)
    const closed = open({ stage: 'closed', step: 'closed' })
    const cancelled = open({ stage: 'cancelled', step: 'cancelled' })
    const items = inboxItems([mine, inHandling, closed, cancelled], {
      viewer: leader,
      now,
    })
    expect(items.map((i) => i.caseId).sort()).toEqual(
      [mine.id, inHandling.id].sort(),
    )
  })

  it('gives a leader new cases they do not own, but never cases in handling owned by someone else', () => {
    const unowned = open({ ownerMemberId: otherId })
    const othersHandling = open({ ...handling, ownerMemberId: otherId })
    const items = inboxItems([unowned, othersHandling], { viewer: leader, now })
    expect(items.map((i) => i.caseId)).toEqual([unowned.id])
    expect(items[0]?.reason.kind).toBe('new_unowned')
  })

  it('never shows a reporter their own report as something to assess', () => {
    const own = open({ ownerMemberId: otherId, reporterMemberId: deputyId })
    expect(inboxItems([own], { viewer: deputy, now })).toEqual([])
    const ownAsLeader = open({
      ownerMemberId: otherId,
      reporterMemberId: leaderId,
    })
    expect(inboxItems([ownAsLeader], { viewer: leader, now })).toEqual([])
  })

  it('gives a teacher only what they own', () => {
    const others = open()
    const theirs = open({ ownerMemberId: teacherId })
    const items = inboxItems([others, theirs], { viewer: teacher, now })
    expect(items.map((i) => i.caseId)).toEqual([theirs.id])
  })

  it('still shows a case the viewer reported and owns', () => {
    const own = open({ ownerMemberId: teacherId, reporterMemberId: teacherId })
    expect(inboxItems([own], { viewer: teacher, now })).toHaveLength(1)
  })
})

describe('inboxItems groups and ranks (AC-4)', () => {
  it('sorts into Forfalt, Snart frist, Venter på deg and Planlagt by the due date in Oslo', () => {
    const overdue = open({ ...handling, dueOn: '2026-10-02' })
    const today = open({ ...handling, dueOn: '2026-10-03' })
    const inSeven = open({ ...handling, dueOn: '2026-10-10' })
    const inEight = open({ ...handling, dueOn: '2026-10-11' })
    const fresh = open()
    const planned = open(handling)
    const items = inboxItems(
      [planned, fresh, inEight, inSeven, today, overdue],
      { viewer: leader, now },
    )
    const group = (c: InboxCase) => items.find((i) => i.caseId === c.id)?.group
    expect(group(overdue)).toBe('forfalt')
    expect(group(today)).toBe('snart')
    expect(group(inSeven)).toBe('snart')
    expect(group(inEight)).toBe('planlagt')
    expect(group(fresh)).toBe('venter')
    expect(group(planned)).toBe('planlagt')
    expect(items.map((i) => i.group)).toEqual([
      'forfalt',
      'snart',
      'snart',
      'venter',
      'planlagt',
      'planlagt',
    ])
  })

  it('puts a new case with a due date soon under Snart frist, not Venter på deg', () => {
    const [item] = inboxItems([open({ dueOn: '2026-10-04' })], {
      viewer: leader,
      now,
    })
    expect(item?.group).toBe('snart')
  })

  it('turns overdue at midnight Oslo time, not UTC', () => {
    const c = open({ ...handling, dueOn: '2026-10-03' })
    const at2359 = new Date('2026-10-03T21:59:00Z')
    const at0001 = new Date('2026-10-03T22:01:00Z')
    expect(inboxItems([c], { viewer: leader, now: at2359 })[0]?.group).toBe(
      'snart',
    )
    const late = inboxItems([c], { viewer: leader, now: at0001 })[0]
    expect(late?.group).toBe('forfalt')
    expect(late?.badge).toEqual({ kind: 'overdue', tone: 'danger', days: 1 })
  })

  it('ranks by severity, then the earliest due date, then the newest case', () => {
    const low = open({ severity: 'low' })
    const none = open()
    const critical = open({ severity: 'critical' })
    const high = open({ severity: 'high' })
    const medium = open({ severity: 'medium' })
    const olderSame = open({ number: 1, severity: 'medium' })
    const items = inboxItems([low, none, olderSame, critical, medium, high], {
      viewer: leader,
      now,
    })
    expect(items.map((i) => i.caseId)).toEqual([
      critical.id,
      high.id,
      medium.id,
      olderSame.id,
      low.id,
      none.id,
    ])
  })

  it('puts the earliest due date first within one severity, none last', () => {
    const later = open({ ...handling, dueOn: '2026-12-01' })
    const sooner = open({ ...handling, dueOn: '2026-11-01' })
    const noDue = open(handling)
    const items = inboxItems([noDue, later, sooner], { viewer: leader, now })
    expect(items.map((i) => i.caseId)).toEqual([sooner.id, later.id, noDue.id])
  })

  it('never lifts an old case for being old', () => {
    const old = open({ number: 2, createdAt: new Date('2020-01-01') })
    const recent = open({ number: 3 })
    const items = inboxItems([old, recent], { viewer: leader, now })
    expect(items.map((i) => i.caseId)).toEqual([recent.id, old.id])
  })
})

describe('inboxItems describes each item (AC-5)', () => {
  it('gives a new case its reporter, the time it was reported, "Nytt" and Vurder', () => {
    const c = open({ classCode: 'B', classLabel: 'Klasse B' })
    const [item] = inboxItems([c], { viewer: leader, now })
    expect(item).toMatchObject({
      reference: `AVV-${c.number}`,
      kind: 'deviation',
      classLabel: 'Klasse B',
      title: c.title,
      badge: { kind: 'new', tone: 'info' },
      reason: {
        kind: 'new_mine',
        reporterName: 'Tor Eriksen',
        at: c.createdAt,
      },
      action: 'vurder',
    })
  })

  it('gives a case in handling the time it entered handling and Behandle', () => {
    const entered = new Date('2026-10-02T12:00:00Z')
    const c = open({ ...handling, stepChangedAt: entered })
    const [item] = inboxItems([c], { viewer: leader, now })
    expect(item).toMatchObject({
      badge: { kind: 'handling', tone: 'neutral' },
      reason: { kind: 'handling', at: entered, step: 'handling' },
      action: 'behandle',
    })
  })

  it('marks a due date today, and one within the week with its date', () => {
    const today = inboxItems([open({ ...handling, dueOn: '2026-10-03' })], {
      viewer: leader,
      now,
    })[0]
    expect(today?.badge).toEqual({
      kind: 'due',
      tone: 'warning',
      dueOn: '2026-10-03',
      today: true,
      days: 0,
    })
    const soon = inboxItems([open({ ...handling, dueOn: '2026-10-06' })], {
      viewer: leader,
      now,
    })[0]
    expect(soon?.badge).toMatchObject({ today: false, dueOn: '2026-10-06' })
  })

  it('leaves out the reporter for a deputy who does not lead the case', () => {
    // A team case with no class: the deputy may read it, but does not read its people.
    const c = open({ ownerMemberId: otherId, audience: 'team' })
    const [item] = inboxItems([c], { viewer: deputy, now })
    expect(item?.reason).toMatchObject({ kind: 'new_unowned' })
    expect(item?.reason).not.toHaveProperty('reporterName', 'Tor Eriksen')
  })

  it('names the reporter to a deputy leading the case in their area', () => {
    const c = open({ ownerMemberId: otherId, area: 'mc' })
    const [item] = inboxItems([c], { viewer: deputy, now })
    expect(item?.reason).toMatchObject({ reporterName: 'Tor Eriksen' })
  })

  it('is pure: the same input gives the same output', () => {
    const cases = [open(), open(handling)]
    expect(inboxItems(cases, { viewer: leader, now })).toEqual(
      inboxItems(cases, { viewer: leader, now }),
    )
  })
})

describe('caseBadge (spec 0007, AC-9)', () => {
  const at = new Date('2026-10-03T08:00:00Z')
  it('shows closed and cancelled cases as such, whatever their due date', () => {
    expect(caseBadge({ stage: 'closed', dueOn: '2026-09-01' }, at)).toEqual({
      kind: 'closed',
      tone: 'ok',
    })
    expect(caseBadge({ stage: 'cancelled', dueOn: undefined }, at)).toEqual({
      kind: 'cancelled',
      tone: 'neutral',
    })
  })

  it('shows an open case the way its inbox row does', () => {
    expect(
      caseBadge({ stage: 'in_progress', dueOn: '2026-10-01' }, at),
    ).toEqual({ kind: 'overdue', tone: 'danger', days: 2 })
    expect(caseBadge({ stage: 'new', dueOn: '2026-10-03' }, at)).toEqual({
      kind: 'due',
      tone: 'warning',
      dueOn: '2026-10-03',
      today: true,
      days: 0,
    })
    expect(caseBadge({ stage: 'in_progress', dueOn: undefined }, at)).toEqual({
      kind: 'handling',
      tone: 'neutral',
    })
  })
})

describe('"Til kontroll" (spec 0019, AC-8)', () => {
  const sent = new Date('2026-10-02T09:15:00Z')
  const inControl = (extra: Partial<InboxCase> = {}) =>
    open({
      type: 'follow_up',
      stage: 'in_progress',
      step: 'for_control',
      ownerMemberId: otherId,
      reporterMemberId: leaderId,
      dueOn: '2026-10-01',
      stepChangedAt: sent,
      viewerRoles: ['controller'],
      ...extra,
    })

  it('lands with the controller in its own group, badge, reason and action', () => {
    const c = inControl()
    const [item, ...rest] = inboxItems([c], { viewer: teacher, now })
    expect(rest).toEqual([])
    expect(item).toMatchObject({
      caseId: c.id,
      reference: `TIL-${c.number}`,
      group: 'kontroll',
      badge: { kind: 'for_control', tone: 'info' },
      reason: { kind: 'for_control', at: sent },
      action: 'kontroller',
    })
  })

  it('shows a case once, with the first reason that matches: the owner sees it as their own work', () => {
    const owned = inControl({ ownerMemberId: teacherId })
    const items = inboxItems([owned], { viewer: teacher, now })
    expect(items).toHaveLength(1)
    expect(items[0]?.reason.kind).toBe('handling')
    expect(items[0]?.group).toBe('forfalt')
  })

  it('needs the place on the case at a step that lists it, so another role or step is not picked', () => {
    expect(
      inboxItems([inControl({ viewerRoles: ['affected'] })], {
        viewer: teacher,
        now,
      }),
    ).toEqual([])
    expect(
      inboxItems([inControl({ step: 'in_progress' })], {
        viewer: teacher,
        now,
      }),
    ).toEqual([])
    expect(
      inboxItems([inControl({ stage: 'closed', step: 'closed' })], {
        viewer: teacher,
        now,
      }),
    ).toEqual([])
  })

  it('gives a leader only the follow ups they control, never every one in control', () => {
    expect(
      inboxItems([inControl({ viewerRoles: [] })], { viewer: leader, now }),
    ).toEqual([])
    const mine = inboxItems([inControl()], { viewer: deputy, now })
    expect(mine.map((i) => i.group)).toEqual(['kontroll'])
  })

  it('puts the group after the dated ones and before the waiting ones', () => {
    const items = inboxItems(
      [
        open({ ownerMemberId: teacherId }),
        inControl(),
        open({ ownerMemberId: teacherId, dueOn: '2026-10-05' }),
      ],
      { viewer: teacher, now },
    )
    expect(items.map((i) => i.group)).toEqual(['snart', 'kontroll', 'venter'])
  })
})

describe('meetings in the inbox (spec 0020, AC-12)', () => {
  const day = 24 * 60 * 60 * 1000
  const planned = (extra: Partial<InboxCase> = {}) =>
    open({
      type: 'meeting',
      stage: 'new',
      step: 'planned',
      ownerMemberId: leaderId,
      reporterMemberId: leaderId,
      dueOn: '2026-10-20',
      viewerRoles: ['participant'],
      ...extra,
    })
  const closedAt = new Date(now.getTime() - 10 * day)
  const closedMeeting = (extra: Partial<InboxCase> = {}) =>
    planned({
      stage: 'closed',
      step: 'closed',
      dueOn: '2026-09-20',
      closedAt,
      minutesVersion: 2,
      ...extra,
    })

  it('invites a participant to a planned meeting, in its own group, badge, reason and action', () => {
    const c = planned()
    const items = inboxItems([c], { viewer: teacher, now })
    expect(items).toEqual([
      expect.objectContaining({
        caseId: c.id,
        reference: `MØT-${c.number}`,
        group: 'invitert',
        badge: { kind: 'invited', tone: 'info' },
        reason: { kind: 'invited', dueOn: '2026-10-20' },
        action: 'apne',
      }),
    ])
    expect(picksCase(c, teacher, now)).toBe(true)
    // Held, the meeting no longer invites anyone.
    expect(
      inboxItems([planned({ stage: 'in_progress', step: 'held' })], {
        viewer: teacher,
        now,
      }),
    ).toEqual([])
    // Only a participant: someone off the meeting is not invited.
    expect(picksCase(planned({ viewerRoles: [] }), teacher, now)).toBe(false)
  })

  it('shows the organiser their own planned meeting as "Planlagt" with "Åpne", never "Vurder"', () => {
    const [item] = inboxItems([planned({ viewerRoles: ['reporter'] })], {
      viewer: leader,
      now,
    })
    expect(item).toMatchObject({
      group: 'planlagt',
      badge: { kind: 'planned', tone: 'neutral' },
      reason: { kind: 'meeting_planned', dueOn: '2026-10-20' },
      action: 'apne',
    })
    // Its date still counts: soon, it waits as "Snart frist".
    const [soon] = inboxItems(
      [planned({ viewerRoles: ['reporter'], dueOn: '2026-10-05' })],
      { viewer: leader, now },
    )
    expect(soon).toMatchObject({
      group: 'snart',
      badge: { kind: 'due' },
      action: 'apne',
    })
  })

  it('asks a current participant to confirm the current minutes of a closed meeting', () => {
    const c = closedMeeting()
    const [item] = inboxItems([c], { viewer: teacher, now })
    expect(item).toMatchObject({
      group: 'referat',
      badge: { kind: 'confirm_minutes', tone: 'warning' },
      reason: { kind: 'confirm_minutes', at: closedAt },
      action: 'bekreft',
    })
    // An older receipt asks again; a receipt for the current version does not.
    expect(
      picksCase(closedMeeting({ minutesReadVersion: 1 }), teacher, now),
    ).toBe(true)
    expect(
      picksCase(closedMeeting({ minutesReadVersion: 2 }), teacher, now),
    ).toBe(false)
    // A removed participant has no place on it, so nothing is asked.
    expect(picksCase(closedMeeting({ viewerRoles: [] }), teacher, now)).toBe(
      false,
    )
    // No minutes, nothing to confirm; cancelled is not closed.
    expect(
      picksCase(closedMeeting({ minutesVersion: undefined }), teacher, now),
    ).toBe(false)
    expect(
      picksCase(
        closedMeeting({ stage: 'cancelled', step: 'cancelled' }),
        teacher,
        now,
      ),
    ).toBe(false)
  })

  it('stops asking 60 days after the latest close', () => {
    const at = (days: number) => new Date(now.getTime() - days * day)
    expect(picksCase(closedMeeting({ closedAt: at(60) }), teacher, now)).toBe(
      true,
    )
    expect(
      picksCase(
        closedMeeting({ closedAt: new Date(at(60).getTime() - 1) }),
        teacher,
        now,
      ),
    ).toBe(false)
    expect(receiptsSince(now)).toEqual(at(60))
  })

  it('never shows a meeting to another leader as new and unowned', () => {
    expect(
      inboxItems([planned({ viewerRoles: [], ownerMemberId: otherId })], {
        viewer: leader,
        now,
      }),
    ).toEqual([])
  })
})

describe('TEA deviations in the inbox (spec 0021, AC-11, AC-5)', () => {
  const verifying = (extra: Partial<InboxCase> = {}) =>
    open({
      type: 'tea_deviation',
      stage: 'in_progress',
      step: 'verifying',
      area: 'mc',
      stepChangedAt: new Date('2026-10-02T09:00:00Z'),
      ...extra,
    })

  it('puts a case at "Til faglig leder" in the faglig leder’s inbox as "Til kontroll", whoever owns it', () => {
    for (const owner of [deputyId, leaderId]) {
      const [item] = inboxItems([verifying({ ownerMemberId: owner })], {
        viewer: leader,
        now,
      })
      expect(item).toMatchObject({
        group: 'kontroll',
        badge: { kind: 'for_control', tone: 'info' },
        reason: {
          kind: 'for_control',
          at: new Date('2026-10-02T09:00:00Z'),
        },
        action: 'kontroller',
      })
    }
  })

  it('leaves it with the deputy who owns it as their own case, never as theirs to check', () => {
    const [item] = inboxItems([verifying({ ownerMemberId: deputyId })], {
      viewer: deputy,
      now,
    })
    expect(item?.action).toBe('behandle')
    expect(item?.group).not.toBe('kontroll')
  })

  it('gives the reporter no item, and nobody a case at another step they do not own', () => {
    expect(
      inboxItems([verifying({ ownerMemberId: deputyId })], {
        viewer: teacher,
        now,
      }),
    ).toEqual([])
    const correcting = verifying({ step: 'correcting', ownerMemberId: otherId })
    expect(picksCase(correcting, deputy, now)).toBe(false)
    expect(picksCase(correcting, leader, now)).toBe(false)
  })

  it('words a historic registration past its deadline as "Etterregistrering", grouped by its stage, not as late', () => {
    const backfill = (extra: Partial<InboxCase>) =>
      open({
        type: 'tea_deviation',
        dueOn: '2026-10-01',
        registrationType: 'backfill',
        ...extra,
      })
    const [fresh] = inboxItems([backfill({})], { viewer: leader, now })
    expect(fresh).toMatchObject({
      group: 'venter',
      badge: { kind: 'backfill', tone: 'neutral' },
    })
    const [working] = inboxItems(
      [backfill({ stage: 'in_progress', step: 'investigating' })],
      { viewer: leader, now },
    )
    expect(working).toMatchObject({
      group: 'planlagt',
      badge: { kind: 'backfill', tone: 'neutral' },
    })
    // An ordinary registration past its deadline is late.
    const [late] = inboxItems([backfill({ registrationType: 'ordinary' })], {
      viewer: leader,
      now,
    })
    expect(late).toMatchObject({
      group: 'forfalt',
      badge: { kind: 'overdue', tone: 'danger', days: 2 },
    })
  })

  it('keeps the flag from a viewer who does not read the report: a deputy outside the area sees the date’s own chip', () => {
    const outside = open({
      type: 'tea_deviation',
      dueOn: '2026-10-01',
      registrationType: 'backfill',
      area: 'tractor',
      ownerMemberId: otherId,
      viewerRoles: ['affected'],
    })
    const [item] = inboxItems([outside], { viewer: deputy, now })
    expect(item?.badge).toEqual({ kind: 'overdue', tone: 'danger', days: 2 })
  })

  it('ignores the flag on any other type, and in `caseBadge` without it', () => {
    expect(
      caseBadge({ stage: 'new', dueOn: '2026-10-01', backfill: true }, now),
    ).toEqual({ kind: 'backfill', tone: 'neutral' })
    expect(caseBadge({ stage: 'new', dueOn: '2026-10-01' }, now)).toEqual({
      kind: 'overdue',
      tone: 'danger',
      days: 2,
    })
    const [deviationItem] = inboxItems(
      [open({ dueOn: '2026-10-01', registrationType: 'backfill' })],
      { viewer: leader, now },
    )
    expect(deviationItem?.badge.kind).toBe('overdue')
  })
})

describe('hospiteringer in the inbox (spec 0026, AC-6)', () => {
  const at = new Date('2026-10-01T08:00:00Z')
  const hos = (extra: Partial<InboxCase> = {}) =>
    open({
      type: 'hospitering',
      stage: 'new',
      step: 'planned',
      ownerMemberId: leaderId,
      reporterMemberId: leaderId,
      dueOn: '2026-10-20',
      stepChangedAt: at,
      savedSections: ['plan'],
      ...extra,
    })
  const observed = (sections: readonly string[], extra = {}) =>
    hos({
      stage: 'in_progress',
      step: 'observed',
      dueOn: '2026-10-01',
      savedSections: ['plan', ...sections],
      ...extra,
    })
  const reasonOf = (c: InboxCase, viewer: InboxViewer) =>
    inboxItems([c], { viewer, now })[0]?.reason.kind

  it('tells everyone on a planned one, under "Planlagt" with "Åpne"', () => {
    const c = hos({ viewerRoles: ['observed'] })
    expect(inboxItems([c], { viewer: teacher, now })).toEqual([
      expect.objectContaining({
        reference: `HOS-${c.number}`,
        group: 'planlagt',
        badge: { kind: 'planned', tone: 'neutral' },
        reason: { kind: 'hospitering_planned', dueOn: '2026-10-20' },
        action: 'apne',
      }),
    ])
    expect(
      reasonOf(hos({ viewerRoles: ['observer', 'reporter'] }), leader),
    ).toBe('hospitering_planned')
    // Nobody else, not even a leader: its new cases never wait for a leader.
    expect(picksCase(hos({ ownerMemberId: otherId }), leader, now)).toBe(false)
    expect(picksCase(hos({ ownerMemberId: otherId }), deputy, now)).toBe(false)
  })

  it('asks the owner to move it once its date has come in Oslo, under "Skriv"', () => {
    const c = hos({ dueOn: '2026-10-03', viewerRoles: ['observer'] })
    expect(inboxItems([c], { viewer: leader, now })).toEqual([
      expect.objectContaining({
        group: 'skriv',
        badge: { kind: 'write', tone: 'warning' },
        reason: { kind: 'hospitering_due', dueOn: '2026-10-03' },
        action: 'apne',
      }),
    ])
    // The observed teacher only hears it is planned; the owner keeps it as planned before.
    expect(reasonOf({ ...c, viewerRoles: ['observed'] }, teacher)).toBe(
      'hospitering_planned',
    )
    expect(reasonOf(hos({ dueOn: '2026-10-04' }), leader)).toBe(
      'hospitering_planned',
    )
  })

  it('asks each voice for its own part in turn, then both for the joint closing', () => {
    const observer = (s: readonly string[]) =>
      observed(s, { viewerRoles: ['observer'] })
    const seen = (s: readonly string[]) =>
      observed(s, { ownerMemberId: otherId, viewerRoles: ['observed'] })
    expect(inboxItems([observer([])], { viewer: leader, now })).toEqual([
      expect.objectContaining({
        group: 'skriv',
        badge: { kind: 'write', tone: 'warning' },
        reason: { kind: 'write_observation', at },
        action: 'skriv',
      }),
    ])
    expect(picksCase(seen([]), teacher, now)).toBe(false)
    expect(reasonOf(seen(['observation']), teacher)).toBe('write_reflection')
    expect(reasonOf(seen(['observation', 'reflection']), teacher)).toBe(
      'joint_closing',
    )
    expect(reasonOf(observer(['observation', 'reflection']), leader)).toBe(
      'joint_closing',
    )
    expect(
      picksCase(
        seen(['observation', 'reflection', 'joint_closing']),
        teacher,
        now,
      ),
    ).toBe(false)
    // The owner with nothing to write keeps it as their own case.
    expect(reasonOf(observer(['observation']), leader)).toBe('handling')
  })

  it('puts "Skriv" after "Referat" and before "Venter på deg"', () => {
    expect(inboxGroups.indexOf('skriv')).toBe(
      inboxGroups.indexOf('referat') + 1,
    )
    expect(inboxGroups.indexOf('skriv')).toBeLessThan(
      inboxGroups.indexOf('venter'),
    )
  })
})

describe('"Rett i TSK" (spec 0035, AC-5)', () => {
  const handed = new Date('2026-10-02T09:15:00Z')
  const toFix = (extra: Partial<InboxCase> = {}) =>
    open({
      type: 'tea_deviation',
      stage: 'in_progress',
      step: 'correcting',
      ownerMemberId: leaderId,
      reporterMemberId: otherId,
      stepChangedAt: handed,
      viewerRoles: ['corrector'],
      ...extra,
    })

  it('lands with the corrector to write, with the four days as its chip', () => {
    const due = toFix({ dueOn: '2026-10-05' })
    const late = toFix({ dueOn: '2026-10-01' })
    const undated = toFix()
    const items = inboxItems([due, late, undated], { viewer: teacher, now })
    const of = (c: InboxCase) => items.find((i) => i.caseId === c.id)
    expect(of(due)).toMatchObject({
      group: 'snart',
      badge: { kind: 'due', days: 2 },
      reason: { kind: 'tea_correct', at: handed },
      action: 'skriv',
    })
    expect(of(late)).toMatchObject({
      group: 'forfalt',
      badge: { kind: 'overdue', days: 2 },
      reason: { kind: 'tea_correct' },
    })
    expect(of(undated)).toMatchObject({
      group: 'skriv',
      badge: { kind: 'write', tone: 'warning' },
    })
  })

  it('is not picked once the case has moved on, and the faglig leder still controls it at verifying', () => {
    expect(
      inboxItems([toFix({ step: 'verifying' })], { viewer: teacher, now }),
    ).toEqual([])
    const [item] = inboxItems(
      [toFix({ step: 'verifying', ownerMemberId: otherId, viewerRoles: [] })],
      { viewer: leader, now },
    )
    expect(item?.reason.kind).toBe('for_control')
  })
})
