import {
  type AddChangeEntryForm,
  entryDateAllowed,
  type NoticeLine,
  noticeState,
} from '@gront-lys/core/notice'
import { osloDay } from '@gront-lys/core/oslo'
import { err, ok } from '@gront-lys/core/result'
import {
  addChangeEntry,
  dismissChangeLine,
  listOfferedClasses,
  markChangeNoticeSent,
  memberNames,
  readChangeNoticeFacts,
  readChangeNoticeHistory,
  removeChangeEntry,
  startChangeNotice,
} from '@gront-lys/db'
import type { SchoolHandlerContext } from '#/features/access/school-fn'

// The change notice page's server function bodies (spec 0038), run by `schoolHandler` on the app
// role for the active faglig leder only. Kept apart from server.ts so integration tests drive them
// through `runSchoolAction`. `now` is read once at the edge (AC-6).

type Ctx<D> = SchoolHandlerContext<D>

// Every member id a line names.
export function lineMembers(line: NoticeLine): readonly string[] {
  switch (line.kind) {
    case 'leader_changed':
    case 'staff_started':
    case 'staff_left':
      return [line.memberId]
    case 'deputy_area_changed':
      return line.memberId ? [line.memberId] : []
    default:
      return []
  }
}

// "Endringsmelding" (AC-2, AC-7, AC-8, AC-11): the pending lines, the dismissed ones, the classes
// not on the letter, the history, and the names and class labels the words need. A name is
// `undefined` for an anonymised person, "[Anonymisert]" at the edge (AC-12).
export async function getChangeNoticeAction(
  { tx, scope }: Ctx<unknown>,
  now = new Date(),
) {
  const today = osloDay(now)
  const read = await readChangeNoticeFacts(tx, {
    schoolId: scope.schoolId,
    today,
  })
  const history = read.started ? await readChangeNoticeHistory(tx) : []
  const classes = await listOfferedClasses(tx)
  const pending = read.started ? read.pending : []
  const dismissed = read.started ? read.dismissed : []
  const historyDismissed = history.flatMap((h) => h.dismissed)
  const names = await memberNames(tx, [
    ...pending.flatMap(lineMembers),
    ...dismissed.flatMap((d) => lineMembers(d.line)),
    ...historyDismissed.flatMap((d) => lineMembers(d.line)),
    ...history.map((h) => h.actorMemberId),
  ])
  const known = read.started ? new Set(read.last.state.classes) : new Set()
  return ok({
    started: read.started,
    today,
    readOnly: scope.access === 'read_only',
    lines: pending,
    dismissed,
    notOnLetter: read.started
      ? noticeState(read.facts).classes.filter((c) => !known.has(c))
      : [],
    history,
    linesKey: read.started ? read.linesKey : undefined,
    names: Object.fromEntries(names),
    classLabels: Object.fromEntries(classes.map((c) => [c.code, c.label])),
  })
}

const actor = (scope: Ctx<unknown>['scope'], now: Date) => ({
  schoolId: scope.schoolId,
  actorMemberId: scope.memberId,
  now,
})

export function startChangeNoticeAction(
  { tx, scope }: Ctx<unknown>,
  now = new Date(),
) {
  return startChangeNotice(tx, actor(scope, now))
}

export function dismissChangeLineAction(
  { tx, scope, data }: Ctx<{ lineKey: string; reason: string }>,
  now = new Date(),
) {
  return dismissChangeLine(tx, { ...actor(scope, now), ...data })
}

export function removeChangeEntryAction(
  { tx, scope, data }: Ctx<{ entryId: string }>,
  now = new Date(),
) {
  return removeChangeEntry(tx, { ...actor(scope, now), entryId: data.entryId })
}

export async function addChangeEntryAction(
  { tx, scope, data }: Ctx<AddChangeEntryForm>,
  now = new Date(),
) {
  if (!entryDateAllowed(data.happenedOn, osloDay(now))) {
    return err('out_of_range' as const)
  }
  return addChangeEntry(tx, {
    ...actor(scope, now),
    topic: data.topic,
    happenedOn: data.happenedOn,
    text: data.text,
  })
}

export function markChangeNoticeSentAction(
  { tx, scope, data }: Ctx<{ linesKey: string }>,
  now = new Date(),
) {
  return markChangeNoticeSent(tx, {
    ...actor(scope, now),
    linesKey: data.linesKey,
  })
}

export type ChangeNoticeData = Extract<
  Awaited<ReturnType<typeof getChangeNoticeAction>>,
  { ok: true }
>['value']
