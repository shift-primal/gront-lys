import type { CaseEvent } from './case.ts'
import type { SectionEntries } from './define.ts'

// One entry and every correction of it (spec 0003; spec 0020, AC-8), named by its root: the
// original entry's id, which links and every other reference use.
export type EntryChain = {
  readonly rootId: string
  // Every entry of the chain, oldest first.
  readonly entries: readonly CaseEvent[]
  // The chain's current state: its latest entry by time, so of two corrections that fork from the
  // same entry the later one wins. A redacted latest entry stays the current state.
  readonly current: CaseEvent
}

// Timeline order: `created_at`, then the id, as the database lists events.
function byTime(a: CaseEvent, b: CaseEvent): number {
  const at = a.createdAt.getTime() - b.createdAt.getTime()
  if (at !== 0) return at
  return a.id < b.id ? -1 : a.id > b.id ? 1 : 0
}

// The entries of one section, by id.
function sectionEntries(
  entries: SectionEntries,
  sectionKey: string,
): ReadonlyMap<string, CaseEvent> {
  return new Map(
    entries
      .filter((e) => e.kind === 'entry_added' && e.sectionKey === sectionKey)
      .map((e) => [e.id, e]),
  )
}

// Follows `corrects_event_id` back to the first entry it reaches in the section. A pointer out of
// the section (the database never writes one) or a loop ends the walk where it is.
function rootIn(
  byId: ReadonlyMap<string, CaseEvent>,
  start: CaseEvent,
): string {
  const seen = new Set<string>()
  let at = start
  for (;;) {
    seen.add(at.id)
    const parentId = at.correctsEventId
    const parent = parentId === undefined ? undefined : byId.get(parentId)
    if (!parent || seen.has(parent.id)) return at.id
    at = parent
  }
}

// The chain root of one entry of the section, or none when the id is no entry of it.
export function chainRootOf(
  entries: SectionEntries,
  sectionKey: string,
  eventId: string,
): string | undefined {
  const byId = sectionEntries(entries, sectionKey)
  const event = byId.get(eventId)
  return event ? rootIn(byId, event) : undefined
}

// Every chain of one entries section, ordered by when its root was written.
export function entryChains(
  entries: SectionEntries,
  sectionKey: string,
): readonly EntryChain[] {
  const byId = sectionEntries(entries, sectionKey)
  const chains = new Map<string, CaseEvent[]>()
  for (const event of [...byId.values()].sort(byTime)) {
    const root = rootIn(byId, event)
    chains.set(root, [...(chains.get(root) ?? []), event])
  }
  return [...chains].flatMap(([rootId, list]): EntryChain[] => {
    const current = list.at(-1)
    return current ? [{ rootId, entries: list, current }] : []
  })
}
