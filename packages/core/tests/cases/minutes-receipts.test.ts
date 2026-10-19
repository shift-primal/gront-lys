import { describe, expect, it } from 'vitest'
import type { MemberActor } from '../../src/access/actor.ts'
import { can, canChange } from '../../src/access/can.ts'
import { caseTarget } from '../../src/access/case.ts'
import { allowedActions, offeredActions } from '../../src/access/view.ts'
import type { CaseContext, CaseEvent, CaseState } from '../../src/cases/case.ts'
import {
  confirmMinutesRead,
  minutesReceipts,
} from '../../src/cases/minutes-receipts.ts'
import { caseEventBodySchema } from '../../src/cases/values.ts'
import type { MemberRole } from '../../src/tenancy/values.ts'

// Spec 0020, AC-11 and AC-15: a participant's read receipt names the minutes version read; the
// page shows each current participant as read, older or unread.

const leaderId = '0199a1b2-0000-7000-8000-00000000000a'
const annaId = '0199a1b2-0000-7000-8000-00000000000b'
const boId = '0199a1b2-0000-7000-8000-00000000000c'
const otherId = '0199a1b2-0000-7000-8000-00000000000d'
const caseId = '0199a1b2-0000-7000-8000-000000000100'
const receiptId = '0199a1b2-0000-7000-8000-000000000200'

const now = new Date('2026-10-03T10:00:00Z')
const ctxOf = (memberId: string): CaseContext => ({
  now,
  actor: { kind: 'member', memberId },
})

function member(role: MemberRole, memberId: string): MemberActor {
  return { kind: 'member', memberId, role, access: 'full', deputyAreas: [] }
}

const leader = member('faglig_leder', leaderId)
const anna = member('teacher', annaId)
const other = member('teacher', otherId)

function meetingState(
  input: {
    stage?: CaseState['case']['stage']
    minutesVersion?: number
    type?: string
  } = {},
): CaseState {
  const stage = input.stage ?? 'in_progress'
  const step =
    stage === 'closed'
      ? 'closed'
      : stage === 'cancelled'
        ? 'cancelled'
        : stage === 'new'
          ? 'planned'
          : 'held'
  return {
    case: {
      id: caseId,
      type: input.type ?? 'meeting',
      number: 1,
      title: 'Veiledning 3.10.2026',
      stage,
      step,
      severity: undefined,
      ownerMemberId: leaderId,
      classCode: undefined,
      dueOn: '2026-10-03',
      category: 'guidance',
      closedAt: stage === 'closed' ? now : undefined,
      audience: 'standard',
      version: 3,
    },
    area: undefined,
    sections:
      input.minutesVersion === undefined
        ? []
        : [
            {
              key: 'minutes',
              content: { summary: 'Vi ble enige.' },
              version: input.minutesVersion,
            },
          ],
    people: [
      { memberId: leaderId, role: 'reporter' },
      { memberId: annaId, role: 'participant' },
      { memberId: boId, role: 'participant' },
    ],
  }
}

let seq = 0
function receipt(memberId: string, version: number, at: Date): CaseEvent {
  seq += 1
  return {
    id: `0199a1b2-0000-7000-8000-${String(seq).padStart(12, '0')}`,
    caseId,
    createdAt: at,
    kind: 'minutes_read',
    actor: { kind: 'member', memberId },
    sectionKey: undefined,
    reason: undefined,
    body: { sectionVersion: version },
    correctsEventId: undefined,
    redaction: undefined,
  }
}

const earlier = new Date('2026-10-01T08:00:00Z')
const later = new Date('2026-10-02T08:00:00Z')

describe('confirmMinutesRead (AC-11)', () => {
  it('writes one minutes_read naming the current version, with the form made id', () => {
    const result = confirmMinutesRead(
      meetingState({ minutesVersion: 2 }),
      { id: receiptId, sectionVersion: 2, receipts: [] },
      ctxOf(annaId),
    )
    expect(result).toEqual({
      ok: true,
      value: {
        events: [
          {
            id: receiptId,
            kind: 'minutes_read',
            actor: { kind: 'member', memberId: annaId },
            body: { sectionVersion: 2 },
          },
        ],
      },
    })
    // The body is what the database stores for the kind.
    const event = result.ok ? result.value.events[0] : undefined
    expect(
      caseEventBodySchema.safeParse({ kind: event?.kind, body: event?.body })
        .success,
    ).toBe(true)
  })

  it('works on a closed and on a cancelled meeting', () => {
    for (const stage of ['closed', 'cancelled'] as const) {
      expect(
        confirmMinutesRead(
          meetingState({ stage, minutesVersion: 1 }),
          { id: receiptId, sectionVersion: 1, receipts: [] },
          ctxOf(annaId),
        ).ok,
      ).toBe(true)
    }
  })

  it('is an empty change when the reader already confirmed this version', () => {
    expect(
      confirmMinutesRead(
        meetingState({ minutesVersion: 2 }),
        {
          id: receiptId,
          sectionVersion: 2,
          receipts: [receipt(annaId, 2, earlier)],
        },
        ctxOf(annaId),
      ),
    ).toEqual({ ok: true, value: { events: [] } })
  })

  it("writes again for a newer version, and never counts someone else's receipt", () => {
    const state = meetingState({ minutesVersion: 2 })
    const input = (receipts: CaseEvent[]) => ({
      id: receiptId,
      sectionVersion: 2,
      receipts,
    })
    expect(
      confirmMinutesRead(
        state,
        input([receipt(annaId, 1, earlier)]),
        ctxOf(annaId),
      ),
    ).toMatchObject({ ok: true, value: { events: [{ kind: 'minutes_read' }] } })
    expect(
      confirmMinutesRead(
        state,
        input([receipt(boId, 2, earlier)]),
        ctxOf(annaId),
      ),
    ).toMatchObject({ ok: true, value: { events: [{ kind: 'minutes_read' }] } })
  })

  it('refuses before the minutes are saved, and a version that is not the current one', () => {
    expect(
      confirmMinutesRead(
        meetingState(),
        { id: receiptId, sectionVersion: 1, receipts: [] },
        ctxOf(annaId),
      ),
    ).toEqual({ ok: false, error: 'section_required' })
    for (const sectionVersion of [1, 3]) {
      expect(
        confirmMinutesRead(
          meetingState({ minutesVersion: 2 }),
          { id: receiptId, sectionVersion, receipts: [] },
          ctxOf(annaId),
        ),
      ).toEqual({ ok: false, error: 'stale' })
    }
  })

  it('refuses a type that has no minutes', () => {
    expect(
      confirmMinutesRead(
        meetingState({ type: 'deviation', minutesVersion: 1 }),
        { id: receiptId, sectionVersion: 1, receipts: [] },
        ctxOf(annaId),
      ),
    ).toEqual({ ok: false, error: 'unknown_section' })
  })
})

describe('minutesReceipts (AC-11)', () => {
  it('reads "Lest" at the latest receipt for the current version, "eldre" for an older one, else "Ikke lest"', () => {
    const receipts = [
      receipt(annaId, 1, earlier),
      receipt(annaId, 2, later),
      receipt(boId, 1, earlier),
    ]
    expect(
      minutesReceipts({
        people: meetingState().people,
        minutesVersion: 2,
        receipts,
      }),
    ).toEqual([
      { memberId: annaId, state: 'read', at: later },
      { memberId: boId, state: 'older' },
    ])
  })

  it('takes the latest receipt by time, whatever order they come in', () => {
    expect(
      minutesReceipts({
        people: meetingState().people,
        minutesVersion: 3,
        receipts: [receipt(annaId, 3, later), receipt(annaId, 2, earlier)],
      })[0],
    ).toEqual({ memberId: annaId, state: 'read', at: later })
  })

  it('counts only current participants: one added later reads "Ikke lest", a removed one is gone', () => {
    const people = [
      { memberId: leaderId, role: 'reporter' as const },
      { memberId: boId, role: 'participant' as const },
      { memberId: otherId, role: 'participant' as const },
    ]
    expect(
      minutesReceipts({
        people,
        minutesVersion: 1,
        receipts: [receipt(annaId, 1, earlier), receipt(boId, 1, earlier)],
      }),
    ).toEqual([
      { memberId: boId, state: 'read', at: earlier },
      { memberId: otherId, state: 'unread' },
    ])
  })

  it('reads everyone as "Ikke lest" while no minutes are saved', () => {
    expect(
      minutesReceipts({
        people: meetingState().people,
        minutesVersion: undefined,
        receipts: [receipt(annaId, 1, earlier)],
      }).map((r) => r.state),
    ).toEqual(['unread', 'unread'])
  })
})

describe('confirmMinutes in can, eventActions and offeredActions (AC-11, AC-15)', () => {
  const target = caseTarget(meetingState({ minutesVersion: 1 }))
  const confirms = (actor: MemberActor) =>
    can(actor, { kind: 'case', target, key: 'confirmMinutes' }).ok

  it('lets only a current participant confirm, never the organiser, a leader or anyone else', () => {
    expect(confirms(anna)).toBe(true)
    expect(confirms(leader)).toBe(false)
    expect(confirms(other)).toBe(false)
    expect(
      can(
        { ...anna, access: 'read_only' },
        { kind: 'case', target, key: 'confirmMinutes' },
      ),
    ).toEqual({ ok: false, error: 'read_only' })
  })

  it('checks a minutes_read event as confirmMinutes', () => {
    const change = confirmMinutesRead(
      meetingState({ minutesVersion: 1 }),
      { id: receiptId, sectionVersion: 1, receipts: [] },
      ctxOf(annaId),
    )
    if (!change.ok) throw new Error(change.error)
    expect(canChange(anna, target, change.value).ok).toBe(true)
    expect(canChange(leader, target, change.value)).toEqual({
      ok: false,
      error: 'forbidden',
    })
  })

  it('still offers the confirm on a closed meeting, beside reopen and redaction only', () => {
    const closed = meetingState({ stage: 'closed', minutesVersion: 1 })
    const offered = offeredActions({
      case: closed.case,
      allowed: allowedActions(anna, closed),
    })
    expect(offered.case).toEqual(['confirmMinutes'])
    expect(
      offeredActions({
        case: closed.case,
        allowed: allowedActions(leader, closed),
      }).case,
    ).toEqual(['reopen', 'redact'])
    const open = meetingState({ minutesVersion: 1 })
    expect(
      offeredActions({ case: open.case, allowed: allowedActions(anna, open) })
        .case,
    ).toEqual(['confirmMinutes'])
  })
})
