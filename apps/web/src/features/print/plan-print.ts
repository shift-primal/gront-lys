import { type LaterRoleChange, roleAt } from '@gront-lys/core/audit'
import { osloDay } from '@gront-lys/core/oslo'
import { hasLeft, type LineStatus } from '@gront-lys/core/planning'
import { changesAfterLock } from '@gront-lys/core/print'
import type { PlanRead } from '@gront-lys/db'
import { m } from '@gront-lys/i18n/messages'
import { auditTime } from '#/features/audit/words'
import type {
  PlanExecutionView,
  PlanHistoryView,
  PlanLineView,
  PlanPageView,
  PlanTeacherView,
} from '#/features/planning/actions'
import {
  day,
  historyWords,
  kindWords,
  methodWords,
  periodText,
  purposeWords,
} from '#/features/planning/words'
import { personWithRole } from './frame'

// The annual plan's printout as words (spec 0036, AC-6, AC-7), from the leader's page view, so
// every status, date and word is the one the page shows. The document only lays it out.

export type PrintRow = { readonly label: string; readonly value: string }

export type ExecutionPrint = {
  readonly head: string
  readonly note: string
  readonly lines: readonly string[]
  // "Trukket tilbake <dato>: <grunn>": printed struck through, and it does not count.
  readonly withdrawn: string | undefined
}

export type LinePrint = {
  readonly topic: string
  readonly meta: string
  readonly rows: readonly PrintRow[]
  readonly executions: readonly ExecutionPrint[]
}

export type TeacherPrint = {
  readonly memberId: string
  readonly heading: string
  readonly lines: readonly LinePrint[]
}

export type ChangePrint = {
  readonly meta: string
  readonly words: readonly string[]
  readonly reason: string | undefined
}

export type PlanPrint = {
  readonly title: string
  readonly facts: readonly PrintRow[]
  readonly method: string
  readonly teachers: readonly TeacherPrint[]
  readonly removed: readonly TeacherPrint[]
  readonly without: {
    readonly names: readonly string[]
    readonly note: string | undefined
  }
  readonly changes: readonly ChangePrint[]
}

// roleAt's `at` texts carry microseconds ("…:05.123000Z"), as the database writes them.
export const roleAtText = (at: Date) => at.toISOString().replace('Z', '000Z')

function statusWords(line: PlanLineView): string {
  const words: Readonly<Record<Exclude<LineStatus, 'removed'>, () => string>> =
    {
      done: m.plan_status_done,
      // No day count on a dated printout (AC-6).
      overdue: m.print_plan_status_overdue,
      left: m.plan_status_left,
      planned: line.addedLate
        ? m.plan_status_added_late
        : m.plan_status_planned,
    }
  return line.status === 'removed'
    ? m.plan_status_removed()
    : words[line.status]()
}

function executionPrint(e: PlanExecutionView, teacher: string): ExecutionPrint {
  const confirmed = e.confirmedAt
    ? m.plan_confirmed_by({ name: teacher, date: day(osloDay(e.confirmedAt)) })
    : m.plan_not_confirmed()
  return {
    head: m.print_plan_execution({
      date: day(e.doneOn),
      method: methodWords[e.method](),
    }),
    note: e.note,
    lines: [
      m.plan_execution_by({ name: e.performedBy }),
      ...(e.coPresent ? [m.print_plan_present({ name: e.coPresent })] : []),
      ...(e.withdrawn ? [] : [confirmed]),
    ],
    withdrawn: e.withdrawn
      ? m.print_plan_withdrawn({
          date: e.withdrawnOn ? day(e.withdrawnOn) : '',
          reason: e.withdrawnReason ?? '',
        })
      : undefined,
  }
}

function linePrint(
  line: PlanLineView,
  teacher: string,
  closed: boolean,
): LinePrint {
  const removal = line.history.findLast((h) => h.kind === 'line_removed')
  const rows: PrintRow[] = [
    { label: m.plan_field_purpose(), value: purposeWords[line.purpose]() },
    ...(line.comment
      ? [{ label: m.plan_field_comment(), value: line.comment }]
      : []),
    line.status === 'removed'
      ? {
          label: m.plan_status_removed(),
          value: m.print_plan_removed_reason({
            date: line.removedAt ? day(osloDay(line.removedAt)) : '',
            reason: removal?.redaction
              ? m.print_redacted()
              : (removal?.reason ?? ''),
          }),
        }
      : { label: m.print_plan_status_label(), value: statusWords(line) },
    ...(closed && line.gapReason
      ? [{ label: m.print_plan_gap_label(), value: line.gapReason }]
      : []),
  ]
  return {
    topic: line.topic,
    meta: m.print_plan_line_meta({
      period: periodText(line.period),
      kind: kindWords[line.kind](),
      klass: line.classLabel ?? m.print_plan_no_class(),
    }),
    rows,
    executions: line.executions.map((e) => executionPrint(e, teacher)),
  }
}

// "Endringer etter låsedatoen" (AC-7): each change with when, who in the role they had then,
// what changed and why. A redacted change keeps its time and actor, and nothing else.
function changePrints(
  view: PlanPageView,
  read: PlanRead,
  roleChanges: ReadonlyMap<string, readonly LaterRoleChange[]>,
): ChangePrint[] {
  const plan = view.plan
  if (!plan) return []
  const views = new Map<string, PlanHistoryView>(
    [
      ...plan.history,
      ...[...view.teachers, ...view.removed].flatMap((t) =>
        t.lines.flatMap((l) => l.history),
      ),
    ].map((h) => [h.id, h]),
  )
  const people = new Map(read.people.map((p) => [p.id, p]))
  return changesAfterLock(plan.lockOn, read.events).flatMap((event) => {
    const shown = views.get(event.id)
    if (!shown) return []
    const actor = people.get(event.actorMemberId)
    const name = actor
      ? [actor.givenName, actor.familyName].filter(Boolean).join(' ')
      : undefined
    const role = actor
      ? roleAt(
          actor.role,
          roleChanges.get(actor.id) ?? [],
          roleAtText(event.createdAt),
        )
      : undefined
    const redacted = shown.redaction !== undefined
    return [
      {
        meta: m.print_plan_change_meta({
          when: auditTime(event.createdAt.toISOString()),
          who: personWithRole(name || undefined, role),
        }),
        words: redacted ? [m.print_redacted()] : historyWords(shown, view),
        reason: redacted
          ? m.print_redacted()
          : shown.reason
            ? m.plan_event_reason({ reason: shown.reason })
            : undefined,
      },
    ]
  })
}

// The ids whose role at the time a change needs (AC-7).
export function changeActorIds(lockOn: string, read: PlanRead): string[] {
  return [
    ...new Set(
      changesAfterLock(lockOn, read.events).map((e) => e.actorMemberId),
    ),
  ]
}

export function planPrint(
  view: PlanPageView,
  read: PlanRead,
  roleChanges: ReadonlyMap<string, readonly LaterRoleChange[]>,
): PlanPrint | undefined {
  const plan = view.plan
  if (!plan) return undefined
  const people = new Map(read.people.map((p) => [p.id, p]))
  const teacherName = (memberId: string) =>
    view.names[memberId] || m.audit_deleted_user()
  const heading = (t: PlanTeacherView) => {
    const person = people.get(t.memberId)
    const who = personWithRole(t.name || undefined, person?.role)
    return person && hasLeft(person) ? m.print_plan_teacher_left({ who }) : who
  }
  const teachers = (of: readonly PlanTeacherView[]) =>
    of.map((t) => ({
      memberId: t.memberId,
      heading: heading(t),
      lines: t.lines.map((l) =>
        linePrint(l, teacherName(l.memberId), plan.closed),
      ),
    }))
  return {
    title: m.print_plan_title({ year: String(view.year) }),
    facts: [
      { label: m.plan_field_lock_on(), value: day(plan.lockOn) },
      ...(plan.createdOn
        ? [{ label: m.plan_field_created(), value: day(plan.createdOn) }]
        : []),
      {
        label: m.print_plan_state_label(),
        value: plan.closedOn
          ? m.print_plan_closed({ date: day(plan.closedOn) })
          : m.print_plan_open(),
      },
    ],
    method: plan.method ?? m.print_plan_method_empty(),
    teachers: teachers(view.teachers),
    removed: teachers(view.removed),
    without: {
      names: view.withoutLine.map((p) => p.name || m.audit_deleted_user()),
      // A past year's plan is checked against who works at the school today.
      note:
        view.year < Number(view.today.slice(0, 4))
          ? m.print_plan_without_note()
          : undefined,
    },
    changes: changePrints(view, read, roleChanges),
  }
}
