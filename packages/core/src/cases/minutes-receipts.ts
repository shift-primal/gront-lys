import { err, ok, type Result } from '../result.ts'
import type {
  CaseChange,
  CaseContext,
  CaseError,
  CaseEvent,
  CasePerson,
  CaseState,
} from './case.ts'
import type { SectionEntries } from './define.ts'
import { caseTypeOf } from './registry.ts'

// A meeting's read receipts (spec 0020, AC-11, AC-12): a participant confirms the minutes version
// they read with a `minutes_read` event, so a later save asks them again. Pure: the receipts come
// from `loadSectionEntries(tx, caseId, 'minutes')` under the row lock, `now` from the edge.

export const minutesSection = 'minutes'
// The inbox asks a participant to confirm for this many days after the latest close (AC-12).
export const receiptDays = 60

// The version a `minutes_read` event names, or none for anything else.
function receiptVersion(event: CaseEvent): number | undefined {
  const version = event.body?.sectionVersion
  return event.kind === 'minutes_read' && typeof version === 'number'
    ? version
    : undefined
}

function byMember(event: CaseEvent, memberId: string): boolean {
  return event.actor.kind === 'member' && event.actor.memberId === memberId
}

// "Jeg har lest referatet" (AC-11): a `minutes_read` naming the current minutes version. Only once
// the minutes are saved (`section_required`), only against the version the page showed (`stale`
// once it changed), and confirming the same version again is an empty change, so a repeat writes
// nothing. Who may confirm is `can`'s `confirmMinutes`, also on a closed meeting.
export function confirmMinutesRead(
  state: CaseState,
  input: {
    // Made by the form, so a repeated submit finds the first receipt.
    readonly id: string
    readonly sectionVersion: number
    // The case's `minutes_read` events, as `loadSectionEntries` reads them.
    readonly receipts: SectionEntries
  },
  ctx: CaseContext,
): Result<CaseChange, CaseError | 'stale'> {
  const def = caseTypeOf(state.case.type, ctx.types)
  if (!Object.hasOwn(def.sections, minutesSection)) {
    return err('unknown_section')
  }
  const minutes = state.sections.find((s) => s.key === minutesSection)
  if (!minutes) return err('section_required')
  if (input.sectionVersion !== minutes.version) return err('stale')
  const actor = ctx.actor
  const already =
    actor.kind === 'member' &&
    input.receipts.some(
      (e) =>
        byMember(e, actor.memberId) && receiptVersion(e) === minutes.version,
    )
  if (already) return ok({ events: [] })
  return ok({
    events: [
      {
        id: input.id,
        kind: 'minutes_read',
        actor,
        body: { sectionVersion: minutes.version },
      },
    ],
  })
}

// One current participant's reading as the page shows it (AC-11): "Lest <dato>" when their
// latest receipt names the current version, "Har lest en eldre versjon" when it names an older
// one, else "Ikke lest".
export type MinutesReceipt =
  | { readonly memberId: string; readonly state: 'read'; readonly at: Date }
  | { readonly memberId: string; readonly state: 'older' | 'unread' }

// Every current `participant` with their receipt state, in the order of `people`. A participant
// added after the minutes were saved has no receipt, so reads "Ikke lest"; a removed one is not
// in `people`, so their receipts stay on the timeline but are not counted. No saved minutes means
// nobody has read them.
export function minutesReceipts(input: {
  readonly people: readonly CasePerson[]
  // The current `minutes` version, none while the minutes are not saved.
  readonly minutesVersion: number | undefined
  readonly receipts: SectionEntries
}): readonly MinutesReceipt[] {
  return input.people
    .filter((p) => p.role === 'participant')
    .map((p): MinutesReceipt => {
      const latest = input.receipts
        .filter(
          (e) => byMember(e, p.memberId) && receiptVersion(e) !== undefined,
        )
        .reduce<CaseEvent | undefined>(
          (last, e) =>
            last === undefined || e.createdAt >= last.createdAt ? e : last,
          undefined,
        )
      if (input.minutesVersion === undefined || latest === undefined) {
        return { memberId: p.memberId, state: 'unread' }
      }
      return receiptVersion(latest) === input.minutesVersion
        ? { memberId: p.memberId, state: 'read', at: latest.createdAt }
        : { memberId: p.memberId, state: 'older' }
    })
}
