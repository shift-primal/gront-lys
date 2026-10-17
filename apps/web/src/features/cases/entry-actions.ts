import {
  caseTarget,
  isCaseLeader,
  sharedEntryIds,
  timelineActor,
} from '@gront-lys/core/access'
import {
  addAffectedPerson,
  addEntry,
  addMeetingDecision,
  removePerson,
  shareEntry,
} from '@gront-lys/core/cases'
import { err } from '@gront-lys/core/result'
import {
  findCaseEvent,
  loadAccessFacts,
  loadSectionEntries,
  memberStatus,
  updateCase,
} from '@gront-lys/db'
import type { SchoolHandlerContext } from '#/features/access/school-fn'
import { staleOf } from './actions'

// The bodies of the entry, share and people server functions of spec 0018 (AC-5, AC-7, AC-15),
// each run by `schoolHandler` after `case.update`, then through `updateCase`, so `can` checks
// the section's writers, the share right or the people right before anything is read or written.

export type AddEntryData = {
  readonly slug: string
  readonly caseId: string
  readonly seenEventId?: string
  // Made by the form when it opens, so a repeated submit adds one entry.
  readonly id: string
  readonly key: string
  readonly content: Record<string, unknown>
  // Share with the affected teacher at once; needs the share right too (`canChange`).
  readonly share?: boolean
  // The entry this one corrects (spec 0003): entries are never edited.
  readonly correctsEventId?: string
}

// `addDeviationEntry`: one new entry in "Fakta" or "Uttalelser". Core checks the content
// against the section's schema; the corrected entry is read only after `can` passed. A meeting's
// decision goes through `addMeetingDecision`, so a leader of the meeting may also correct a
// redacted one (spec 0020, AC-8).
export async function addDeviationEntryAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<AddEntryData>) {
  const ctx = { now: new Date(), actor: timelineActor(actor) }
  const result = await updateCase(tx, {
    caseId: data.caseId,
    seenEventId: data.seenEventId,
    actor,
    replay: { id: data.id, kind: 'entry_added' },
    action: { key: 'addEntry', section: data.key },
    act: async (state) => {
      const corrected = data.correctsEventId
        ? await findCaseEvent(tx, {
            caseId: data.caseId,
            eventId: data.correctsEventId,
          })
        : undefined
      if (
        state.case.type === 'meeting' &&
        data.key === 'decisions' &&
        !data.share
      ) {
        return addMeetingDecision(
          state,
          {
            id: data.id,
            content: data.content,
            correctsEventId: data.correctsEventId,
            corrected,
            byLeader: isCaseLeader(actor, caseTarget(state)),
            // Under the row lock `updateCase` took, so the chain is the one the write lands on.
            entries: data.correctsEventId
              ? await loadSectionEntries(tx, state.case.id, 'decisions')
              : [],
          },
          ctx,
        )
      }
      return addEntry(
        state,
        {
          id: data.id,
          key: data.key,
          content: data.content,
          share: data.share,
          correctsEventId: data.correctsEventId,
          corrected,
        },
        ctx,
      )
    },
  })
  if (!result.ok) {
    return typeof result.error === 'string'
      ? { ok: false as const, error: result.error }
      : staleOf(tx, result.error, data.seenEventId)
  }
  return { ok: true as const, value: { id: data.id } }
}

export type ShareData = {
  readonly slug: string
  readonly caseId: string
  readonly seenEventId?: string
  readonly key: string
  readonly entryEventId: string
  readonly shared: boolean
}

// `shareCaseEntry`: share one entry with the affected teacher, or stop sharing it. The latest
// share event wins; sharing what is already shared writes nothing.
export async function shareCaseEntryAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<ShareData>) {
  const ctx = { now: new Date(), actor: timelineActor(actor) }
  const result = await updateCase(tx, {
    caseId: data.caseId,
    seenEventId: data.seenEventId,
    actor,
    action: { key: 'shareEntry', section: data.key },
    act: async (state) => {
      const facts = await loadAccessFacts(tx, { caseId: data.caseId })
      return shareEntry(
        state,
        {
          key: data.key,
          entry: await findCaseEvent(tx, {
            caseId: data.caseId,
            eventId: data.entryEventId,
          }),
          shared: data.shared,
          isShared: sharedEntryIds(facts.shareEvents).has(data.entryEventId),
        },
        ctx,
      )
    },
  })
  if (!result.ok) {
    return typeof result.error === 'string'
      ? { ok: false as const, error: result.error }
      : staleOf(tx, result.error, data.seenEventId)
  }
  return { ok: true as const, value: { shared: data.shared } }
}

export type PersonData = {
  readonly slug: string
  readonly caseId: string
  readonly seenEventId?: string
  readonly memberId: string
  // Only the affected teacher; the controller is set by "Send til kontroll" alone, so `can`
  // refuses it here with `forbidden` (spec 0019, AC-6).
  readonly role: 'affected' | 'controller'
  readonly add: boolean
}

// `changeCasePerson`: add or remove the affected teacher (AC-5). Adding checks again, at this
// moment, that the member is an active teaching member, read only after `can` passed.
export async function changeCasePersonAction({
  tx,
  actor,
  data,
}: SchoolHandlerContext<PersonData>) {
  const ctx = { now: new Date(), actor: timelineActor(actor) }
  const result = await updateCase(tx, {
    caseId: data.caseId,
    seenEventId: data.seenEventId,
    actor,
    action: { key: data.add ? 'addPerson' : 'removePerson', role: data.role },
    act: async (state) =>
      data.role !== 'affected'
        ? err('role_not_allowed')
        : data.add
          ? addAffectedPerson(
              state,
              {
                memberId: data.memberId,
                member: await memberStatus(tx, { memberId: data.memberId }),
              },
              ctx,
            )
          : removePerson(
              state,
              { memberId: data.memberId, role: data.role },
              ctx,
            ),
  })
  if (!result.ok) {
    return typeof result.error === 'string'
      ? { ok: false as const, error: result.error }
      : staleOf(tx, result.error, data.seenEventId)
  }
  return { ok: true as const, value: { added: data.add } }
}
