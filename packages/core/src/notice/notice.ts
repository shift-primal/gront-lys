import { z } from 'zod'
import { addDays, osloDay } from '../oslo.ts'
import type { EmploymentStatus } from '../people/teacher.ts'
import {
  type DeputyArea,
  deputyAreas,
  type MemberEventKind,
  type MemberRole,
  type MemberStatus,
} from '../tenancy/values.ts'

// The change notice to Statens vegvesen (spec 0038): what Statens vegvesen last heard about the
// school (a stored `NoticeState`), compared with the school today, gives the lines of the next
// letter. Pure: the edge reads the rows and passes `today`; words are added at the edge.

// Teaching staff (AC-4): the roles that teach. Office staff are not "undervisningspersonell".
const staffRoles: readonly MemberRole[] = [
  'faglig_leder',
  'deputy_lead',
  'teacher',
]
const staffStatuses: readonly MemberStatus[] = ['no_login', 'invited', 'active']

// What a leader may add by hand (AC-9). The list also generates the CHECK.
export const changeEntryTopics = [
  'owner_changed',
  'school_closing',
  'opening_hours_changed',
  'other',
] as const
export const changeEntryTopicSchema = z.enum(changeEntryTopics)
export type ChangeEntryTopic = z.infer<typeof changeEntryTopicSchema>

export const changeNoticeKinds = ['baseline', 'sent'] as const
export type ChangeNoticeKind = (typeof changeNoticeKinds)[number]
export const changeEntryKinds = ['manual', 'dismissal'] as const
export type ChangeEntryKind = (typeof changeEntryKinds)[number]

const day = z.iso.date()
const placeSchema = z.object({
  street: z.string(),
  postcode: z.string(),
  city: z.string(),
})
export type NoticePlace = z.infer<typeof placeSchema>

// AC-4: the state as Statens vegvesen knows it, stored on every `change_notice` row.
export const noticeStateSchema = z.object({
  v: z.literal(1),
  legalName: z.string().optional(),
  orgNumber: z.string(),
  placeOfBusiness: placeSchema.optional(),
  classes: z.array(z.string()).readonly(),
  leaderMemberId: z.uuid().optional(),
  // One holder or none per deputy area (spec 0015).
  areaHolders: z.object({
    mc: z.uuid().optional(),
    am146: z.uuid().optional(),
    tractor: z.uuid().optional(),
  } satisfies Record<DeputyArea, unknown>),
  staff: z.array(z.uuid()).readonly(),
})
export type NoticeState = z.infer<typeof noticeStateSchema>

// How fast a line must reach Statens vegvesen (AC-6): "straks" under tof § 5-3 (6), two weeks
// under § 5-3 (7), or opening hours (§ 5-3 (3)), which sets no deadline.
export type NoticeRule = 'straks' | 'two_weeks' | 'opening_hours'

const lineBase = {
  key: z.string().max(120),
  date: day,
}
export const noticeLineSchema = z.discriminatedUnion('kind', [
  z.object({
    ...lineBase,
    kind: z.literal('legal_name_changed'),
    from: z.string(),
    to: z.string().optional(),
  }),
  z.object({
    ...lineBase,
    kind: z.literal('org_number_changed'),
    from: z.string(),
    to: z.string(),
  }),
  z.object({
    ...lineBase,
    kind: z.literal('place_of_business_changed'),
    from: placeSchema,
    to: placeSchema.optional(),
  }),
  z.object({
    ...lineBase,
    kind: z.literal('class_removed'),
    classCode: z.string(),
  }),
  z.object({
    ...lineBase,
    kind: z.literal('leader_changed'),
    memberId: z.uuid(),
  }),
  z.object({
    ...lineBase,
    kind: z.literal('deputy_area_changed'),
    area: z.enum(deputyAreas),
    memberId: z.uuid().optional(),
  }),
  z.object({
    ...lineBase,
    kind: z.literal('staff_started'),
    memberId: z.uuid(),
    withdrawnInvite: z.boolean(),
  }),
  z.object({
    ...lineBase,
    kind: z.literal('staff_left'),
    memberId: z.uuid(),
  }),
  z.object({
    ...lineBase,
    kind: z.literal('manual'),
    entryId: z.uuid(),
    topic: changeEntryTopicSchema,
    text: z.string(),
  }),
])
export type NoticeLine = z.infer<typeof noticeLineSchema>
export type NoticeLineKind = NoticeLine['kind']

// The lines a sent row holds (AC-10), versioned like the state (AC-4).
export const noticeLinesSchema = z.object({
  v: z.literal(1),
  lines: z.array(noticeLineSchema).readonly(),
})

// Stored values parse by their `v`; an unknown one throws, since only a bug writes one (AC-4).
export function parseNoticeState(value: unknown): NoticeState {
  return noticeStateSchema.parse(value)
}
export function parseNoticeLines(value: unknown): readonly NoticeLine[] {
  return noticeLinesSchema.parse(value).lines
}

// A dismissal's stored line (`change_notice_entry.line`), versioned like the rest (AC-4, AC-8).
export const storedLineSchema = z.object({
  v: z.literal(1),
  line: noticeLineSchema,
})

export function storedLine(line: NoticeLine): z.infer<typeof storedLineSchema> {
  return { v: 1, line }
}

export function parseStoredLine(value: unknown): NoticeLine {
  return storedLineSchema.parse(value).line
}

// The school today, as the edge reads it.
export type NoticeMember = {
  readonly id: string
  readonly role: MemberRole
  readonly status: MemberStatus
  readonly createdAt: Date
  readonly employmentStatus: EmploymentStatus | undefined
  readonly employedFrom: string | undefined
  readonly employedTo: string | undefined
  readonly deactivatedAt: Date | undefined
}

// A `member_event` after the last row (the edge reads only those). `toRole` is set on
// `role_changed`.
export type NoticeMemberEvent = {
  readonly memberId: string
  readonly kind: MemberEventKind
  readonly toRole: MemberRole | undefined
  readonly at: Date
}

export type NoticeFacts = {
  readonly legalName: string | undefined
  readonly orgNumber: string
  readonly placeOfBusiness: NoticePlace | undefined
  // Every `class_offered` period, current and removed.
  readonly classPeriods: readonly {
    readonly code: string
    readonly removedOn: string | undefined
  }[]
  readonly areaAssignments: readonly {
    readonly area: DeputyArea
    readonly memberId: string
    readonly assignedOn: string
    readonly endedOn: string | undefined
  }[]
  readonly members: readonly NoticeMember[]
  // After the last row only, oldest first.
  readonly memberEvents: readonly NoticeMemberEvent[]
  readonly schoolEvents: readonly {
    readonly kind:
      | 'legal_name_changed'
      | 'org_number_changed'
      | 'place_of_business_changed'
    readonly at: Date
  }[]
}

// The newest `change_notice` row, and the oldest one still kept (the start, AC-5).
export type NoticeLast = {
  readonly state: NoticeState
  readonly at: Date
}

// A pending `change_notice_entry`.
export type NoticeEntry =
  | {
      readonly kind: 'manual'
      readonly id: string
      readonly topic: ChangeEntryTopic
      readonly happenedOn: string
      readonly text: string
    }
  | {
      readonly kind: 'dismissal'
      readonly id: string
      readonly lineKey: string
      readonly line: NoticeLine
      readonly reason: string
    }

export function onStaff(member: NoticeMember): boolean {
  return (
    staffRoles.includes(member.role) &&
    staffStatuses.includes(member.status) &&
    member.employmentStatus !== 'left'
  )
}

// AC-4: today's state, as a new row stores it.
export function noticeState(facts: NoticeFacts): NoticeState {
  const current = facts.classPeriods.filter((p) => p.removedOn === undefined)
  const holders = Object.fromEntries(
    deputyAreas.map((area) => [
      area,
      facts.areaAssignments.find(
        (a) => a.area === area && a.endedOn === undefined,
      )?.memberId,
    ]),
  ) as NoticeState['areaHolders']
  return {
    v: 1,
    legalName: facts.legalName,
    orgNumber: facts.orgNumber,
    placeOfBusiness: facts.placeOfBusiness,
    classes: [...new Set(current.map((p) => p.code))].sort(),
    leaderMemberId: facts.members.find(
      (m) => m.role === 'faglig_leder' && m.status === 'active',
    )?.id,
    areaHolders: holders,
    staff: facts.members
      .filter(onStaff)
      .map((m) => m.id)
      .sort(),
  }
}

// A 64 bit FNV-1a digest of the UTF-16 code units as 16 hex digits: stable, pure and short
// enough for a key (AC-5, AC-10). Not for secrets.
export function digest(text: string): string {
  let hash = 0xcbf29ce484222325n
  for (let i = 0; i < text.length; i++) {
    hash ^= BigInt(text.charCodeAt(i))
    hash = (hash * 0x100000001b3n) & 0xffffffffffffffffn
  }
  return hash.toString(16).padStart(16, '0')
}

function keyOf(kind: NoticeLineKind, subject: string, value: unknown): string {
  return `${kind}|${subject}|${value === undefined ? 'none' : digest(JSON.stringify(value))}`
}

function samePlace(a: NoticePlace | undefined, b: NoticePlace | undefined) {
  return (
    a?.street === b?.street &&
    a?.postcode === b?.postcode &&
    a?.city === b?.city
  )
}

// AC-5: one line per difference between the last state and today, by date, then key. Manual
// entries are lines; dismissals are not applied here (see `pendingLines`).
export function noticeLines(input: {
  readonly last: NoticeLast
  readonly start: NoticeLast
  readonly facts: NoticeFacts
  readonly entries: readonly NoticeEntry[]
  readonly today: string
}): readonly NoticeLine[] {
  const { last, start, facts, today } = input
  const was = last.state
  const now = noticeState(facts)
  const lastDay = osloDay(last.at)
  const startDay = osloDay(start.at)
  const lines: NoticeLine[] = []
  const firstSchoolEvent = (
    kind: NoticeFacts['schoolEvents'][number]['kind'],
  ) => {
    const at = facts.schoolEvents.find((e) => e.kind === kind)?.at
    return at ? osloDay(at) : lastDay
  }
  const eventsOf = (memberId: string, kinds: readonly MemberEventKind[]) =>
    facts.memberEvents.filter(
      (e) => e.memberId === memberId && kinds.includes(e.kind),
    )
  const firstEventDay = (
    memberId: string,
    kinds: readonly MemberEventKind[],
  ) => {
    const at = eventsOf(memberId, kinds)[0]?.at
    return at ? osloDay(at) : undefined
  }

  if (was.legalName !== undefined && was.legalName !== now.legalName) {
    lines.push({
      kind: 'legal_name_changed',
      key: keyOf('legal_name_changed', 'school', now.legalName),
      date: firstSchoolEvent('legal_name_changed'),
      from: was.legalName,
      to: now.legalName,
    })
  }
  if (was.orgNumber !== now.orgNumber) {
    lines.push({
      kind: 'org_number_changed',
      key: keyOf('org_number_changed', 'school', now.orgNumber),
      date: firstSchoolEvent('org_number_changed'),
      from: was.orgNumber,
      to: now.orgNumber,
    })
  }
  if (
    was.placeOfBusiness !== undefined &&
    !samePlace(was.placeOfBusiness, now.placeOfBusiness)
  ) {
    lines.push({
      kind: 'place_of_business_changed',
      key: keyOf('place_of_business_changed', 'school', now.placeOfBusiness),
      date: firstSchoolEvent('place_of_business_changed'),
      from: was.placeOfBusiness,
      to: now.placeOfBusiness,
    })
  }

  for (const code of was.classes) {
    if (now.classes.includes(code)) continue
    const ended = facts.classPeriods
      .filter(
        (p) =>
          p.code === code &&
          p.removedOn !== undefined &&
          p.removedOn >= lastDay,
      )
      .map((p) => p.removedOn as string)
      .sort()
    lines.push({
      kind: 'class_removed',
      key: keyOf('class_removed', code, undefined),
      date: ended[0] ?? lastDay,
      classCode: code,
    })
  }

  if (
    now.leaderMemberId !== undefined &&
    now.leaderMemberId !== was.leaderMemberId
  ) {
    const kinds: readonly MemberEventKind[] = [
      'invite_accepted',
      'role_changed',
      'member_deactivated',
    ]
    const days = [now.leaderMemberId, was.leaderMemberId]
      .flatMap((id) => (id ? eventsOf(id, kinds) : []))
      .map((e) => osloDay(e.at))
      .sort()
    lines.push({
      kind: 'leader_changed',
      key: keyOf('leader_changed', now.leaderMemberId, undefined),
      date: days[0] ?? lastDay,
      memberId: now.leaderMemberId,
    })
  }

  for (const area of deputyAreas) {
    const before = was.areaHolders[area]
    const after = now.areaHolders[area]
    if (before === after) continue
    const date = after
      ? facts.areaAssignments.find(
          (a) => a.area === area && a.memberId === after && !a.endedOn,
        )?.assignedOn
      : facts.areaAssignments
          .filter(
            (a) =>
              a.area === area &&
              a.memberId === before &&
              a.endedOn !== undefined &&
              a.endedOn >= lastDay,
          )
          .map((a) => a.endedOn as string)
          .sort()[0]
    lines.push({
      kind: 'deputy_area_changed',
      key: keyOf('deputy_area_changed', area, after),
      date: date ?? lastDay,
      area,
      memberId: after,
    })
  }

  const returnKinds: readonly MemberEventKind[] = [
    'member_reactivated',
    'role_changed',
    'employment_changed',
  ]
  const startLine = (m: NoticeMember, date: string): NoticeLine => ({
    kind: 'staff_started',
    key: keyOf('staff_started', m.id, undefined),
    date,
    memberId: m.id,
    withdrawnInvite:
      m.status === 'no_login' &&
      eventsOf(m.id, ['invite_withdrawn']).length > 0,
  })
  const leftDay = (m: NoticeMember) =>
    m.employedTo ??
    (m.deactivatedAt ? osloDay(m.deactivatedAt) : undefined) ??
    facts.memberEvents
      .filter(
        (e) =>
          e.memberId === m.id &&
          e.kind === 'role_changed' &&
          e.toRole !== undefined &&
          !staffRoles.includes(e.toRole),
      )
      .map((e) => osloDay(e.at))[0] ??
    lastDay
  const leftLine = (m: NoticeMember, date: string): NoticeLine => ({
    kind: 'staff_left',
    key: keyOf('staff_left', m.id, undefined),
    date,
    memberId: m.id,
  })

  for (const m of facts.members) {
    const before = was.staff.includes(m.id)
    const after = onStaff(m)
    const createdAfterLast = m.createdAt > last.at
    if (!before && after) {
      if (createdAfterLast) {
        const date = m.employedFrom ?? osloDay(m.createdAt)
        const lateEntry =
          m.createdAt > start.at &&
          m.employedFrom !== undefined &&
          m.employedFrom < startDay
        if (!lateEntry) lines.push(startLine(m, date))
      } else {
        lines.push(startLine(m, firstEventDay(m.id, returnKinds) ?? lastDay))
      }
    } else if (before && !after) {
      lines.push(leftLine(m, leftDay(m)))
    } else if (!before && !after && staffRoles.includes(m.role)) {
      // Joined and left between two letters (AC-5).
      const touched =
        createdAfterLast ||
        eventsOf(m.id, ['member_invited', ...returnKinds]).length > 0
      if (!touched) continue
      const accepted = eventsOf(m.id, ['invite_accepted']).length > 0
      const fromOk =
        m.employedFrom !== undefined &&
        m.employedFrom <= today &&
        m.employedFrom >= lastDay
      if (!accepted && !fromOk) continue
      const date =
        (fromOk ? m.employedFrom : undefined) ??
        firstEventDay(m.id, ['invite_accepted']) ??
        lastDay
      lines.push(startLine(m, date), leftLine(m, leftDay(m)))
    }
  }

  for (const entry of input.entries) {
    if (entry.kind !== 'manual') continue
    lines.push({
      kind: 'manual',
      key: `manual|${entry.id}|none`,
      date: entry.happenedOn,
      entryId: entry.id,
      topic: entry.topic,
      text: entry.text,
    })
  }

  // Code unit order, the same on every runtime and locale.
  const order = (x: string, y: string) => (x < y ? -1 : x > y ? 1 : 0)
  return lines.sort((a, b) => order(a.date, b.date) || order(a.key, b.key))
}

// AC-5, AC-8: the lines left once dismissals are taken out, and the dismissals themselves, with
// whether each still matches a line.
export function pendingLines(
  lines: readonly NoticeLine[],
  entries: readonly NoticeEntry[],
): {
  readonly pending: readonly NoticeLine[]
  readonly dismissed: readonly (NoticeEntry & {
    readonly kind: 'dismissal'
    readonly matches: boolean
  })[]
} {
  const dismissals = entries.filter(
    (e): e is Extract<NoticeEntry, { kind: 'dismissal' }> =>
      e.kind === 'dismissal',
  )
  const dismissedKeys = new Set(dismissals.map((d) => d.lineKey))
  const keys = new Set(lines.map((l) => l.key))
  return {
    pending: lines.filter((l) => !dismissedKeys.has(l.key)),
    dismissed: dismissals.map((d) => ({ ...d, matches: keys.has(d.lineKey) })),
  }
}

export function lineRule(line: NoticeLine): NoticeRule {
  if (line.kind === 'staff_started' || line.kind === 'staff_left') {
    return 'two_weeks'
  }
  if (line.kind === 'manual' && line.topic === 'opening_hours_changed') {
    return 'opening_hours'
  }
  return 'straks'
}

// AC-6: the deadline, and how the badge reads on `today`.
export type LineStatus =
  | { readonly state: 'upcoming'; readonly due: string } // "Meldes <dato>" / "Frist <dato>"
  | { readonly state: 'today'; readonly due: string } // "Meldes i dag"
  | { readonly state: 'overdue'; readonly due: string } // "Skulle vært meldt <dato>"
  | { readonly state: 'no_deadline' } // opening hours

export function lineStatus(line: NoticeLine, today: string): LineStatus {
  const rule = lineRule(line)
  if (rule === 'opening_hours') return { state: 'no_deadline' }
  const due = rule === 'two_weeks' ? addDays(line.date, 14) : line.date
  if (today > due) return { state: 'overdue', due }
  if (rule === 'straks' && today === due) return { state: 'today', due }
  return { state: 'upcoming', due }
}

export function lineTone(
  line: NoticeLine,
  today: string,
): 'warning' | 'danger' {
  return lineStatus(line, today).state === 'overdue' ? 'danger' : 'warning'
}

// AC-10: what the page saw, so "Merk som sendt" and the letter refuse a list that has changed
// since. Each pending line's key and date, the pending entry ids, sorted.
export function linesKey(
  pending: readonly NoticeLine[],
  entries: readonly NoticeEntry[],
): string {
  const parts = [
    ...pending.map((l) => `l:${l.key}@${l.date}`),
    ...entries.map((e) => `e:${e.id}`),
  ].sort()
  return digest(parts.join('\n'))
}

// AC-7 and AC-13: how many lines wait, and how many are past their deadline.
export function noticeTally(
  pending: readonly NoticeLine[],
  today: string,
): { readonly count: number; readonly overdue: number } {
  return {
    count: pending.length,
    overdue: pending.filter((l) => lineStatus(l, today).state === 'overdue')
      .length,
  }
}
