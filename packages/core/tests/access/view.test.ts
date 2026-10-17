import { describe, expect, it } from 'vitest'
import type { AccessActor, MemberActor } from '../../src/access/actor.ts'
import {
  allowedActions,
  caseView,
  offeredActions,
  sharedEntryIds,
} from '../../src/access/view.ts'
import type { CaseEvent, CaseState } from '../../src/cases/case.ts'
import type { MemberRole } from '../../src/tenancy/values.ts'

const leaderId = '0199a1b2-0000-7000-8000-00000000000a'
const reporterId = '0199a1b2-0000-7000-8000-00000000000b'
const affectedId = '0199a1b2-0000-7000-8000-00000000000c'
const deputyId = '0199a1b2-0000-7000-8000-00000000000d'
const caseId = '0199a1b2-0000-7000-8000-000000000100'

function member(role: MemberRole, memberId: string): MemberActor {
  return {
    kind: 'member',
    memberId,
    role,
    access: 'full',
    deputyAreas: role === 'deputy_lead' ? ['mc'] : [],
  }
}

const leader = member('faglig_leder', leaderId)
const reporter = member('teacher', reporterId)
const affected = member('teacher', affectedId)

const state: CaseState = {
  case: {
    id: caseId,
    type: 'deviation',
    number: 1,
    title: 'Glemte speilkontroll',
    stage: 'in_progress',
    step: 'handling',
    severity: 'high',
    ownerMemberId: leaderId,
    classCode: 'B',
    dueOn: undefined,
    category: undefined,
    closedAt: undefined,
    audience: 'standard',
    version: 4,
  },
  area: undefined,
  sections: [
    {
      key: 'description',
      content: { text: 'Hva skjedde', suggestedAffectedMemberId: affectedId },
      version: 1,
    },
    {
      key: 'parties',
      content: { parties: [{ role: 'student', label: 'E-4821' }] },
      version: 1,
    },
    {
      key: 'assessment',
      content: { text: 'Vurdert', finding: 'deviation', immediateAction: true },
      version: 1,
    },
    {
      key: 'conclusion',
      content: { text: 'Ferdig', outcome: 'confirmed' },
      version: 1,
    },
  ],
  people: [
    { memberId: reporterId, role: 'reporter' },
    { memberId: affectedId, role: 'affected' },
  ],
}

let n = 0
function event(
  kind: CaseEvent['kind'],
  actorId: string,
  extra: Partial<CaseEvent> = {},
): CaseEvent {
  n += 1
  return {
    id: `0199a1b2-0000-7000-8000-${String(n).padStart(12, '0')}`,
    caseId,
    createdAt: new Date(`2026-09-30T10:00:${String(n).padStart(2, '0')}Z`),
    kind,
    actor: { kind: 'member', memberId: actorId },
    sectionKey: undefined,
    reason: undefined,
    body: undefined,
    correctsEventId: undefined,
    redaction: undefined,
    ...extra,
  }
}

const created = event('created', reporterId, {
  body: {
    title: 'Glemte speilkontroll',
    step: 'reported',
    ownerMemberId: leaderId,
  },
})
const addedReporter = event('person_added', reporterId, {
  body: { memberId: reporterId, role: 'reporter' },
})
const addedAffected = event('person_added', leaderId, {
  body: { memberId: affectedId, role: 'affected' },
})
const description = event('section_saved', reporterId, {
  sectionKey: 'description',
  body: { content: { text: 'Hva skjedde' } },
})
const factOne = event('entry_added', leaderId, {
  sectionKey: 'facts',
  body: { content: { text: 'Skjedde kl. 10' } },
})
const factTwo = event('entry_added', leaderId, {
  sectionKey: 'facts',
  body: { content: { text: 'Eleven var redd' } },
})
const shared = event('entry_shared', leaderId, {
  sectionKey: 'facts',
  body: { entryEventId: factOne.id },
})
const statement = event('entry_added', leaderId, {
  sectionKey: 'statements',
  body: { content: { text: 'Sa at speilet var stilt', givenBy: 'student' } },
})
const hiddenStatement = event('entry_added', leaderId, {
  sectionKey: 'statements',
  body: {
    content: { text: 'Kollega mener noe annet', givenBy: 'other_teacher' },
  },
})
const sharedStatement = event('entry_shared', leaderId, {
  sectionKey: 'statements',
  body: { entryEventId: statement.id },
})
const parties = event('section_saved', leaderId, {
  sectionKey: 'parties',
  body: { content: { parties: [{ role: 'student', label: 'E-4821' }] } },
})
const note = event('note_added', leaderId, { body: { text: 'Snakk med Ola' } })
const moved = event('step_changed', leaderId, {
  body: { from: 'reported', to: 'handling' },
})

const events = [
  created,
  addedReporter,
  addedAffected,
  description,
  factOne,
  factTwo,
  shared,
  statement,
  hiddenStatement,
  sharedStatement,
  parties,
  note,
  moved,
]
const shareEvents = [
  { kind: 'entry_shared', entryEventId: factOne.id },
  { kind: 'entry_shared', entryEventId: statement.id },
] as const

function view(actor: AccessActor) {
  return caseView(actor, {
    state,
    events,
    shareEvents,
    everPersonIds: [reporterId, affectedId],
  })
}

describe('caseView (AC-10 to AC-15)', () => {
  it('shows the faglig leder everything, unmasked', () => {
    const v = view(leader)
    expect(v.events).toHaveLength(events.length)
    expect(v.people).toEqual(state.people)
    expect(v.sections).toEqual(state.sections)
    expect(v.events.every((e) => e.actor.kind === 'member')).toBe(true)
  })

  it('shows the affected teacher the spine, the shared fact and themselves, with the reporter masked', () => {
    const v = view(affected)
    expect(v.events.map((e) => e.id)).toEqual([
      created.id,
      addedAffected.id,
      factOne.id,
      statement.id,
      moved.id,
    ])
    expect(v.events[0]?.actor).toEqual({ kind: 'masked' })
    // The owner is never masked.
    expect(v.events[1]?.actor).toEqual({ kind: 'member', memberId: leaderId })
    expect(v.people).toEqual([{ memberId: affectedId, role: 'affected' }])
    expect(v.sections).toEqual([])
  })

  it('gives the affected teacher shared facts and statements only: no description, suggestion, parties, assessment or conclusion (spec 0018, AC-15)', () => {
    const v = view(affected)
    expect(v.readsSections).toEqual([])
    expect(v.sharedSections).toEqual(['facts', 'statements'])
    expect(v.events.some((e) => e.id === hiddenStatement.id)).toBe(false)
    expect(v.events.some((e) => e.sectionKey === 'parties')).toBe(false)
    // The suggestion lives in the description, which they never read.
    expect(JSON.stringify(v)).not.toContain('suggestedAffectedMemberId')
    expect(JSON.stringify(v)).not.toContain('E-4821')
    expect(v.allowed.sections).toEqual({
      description: [],
      facts: [],
      statements: [],
      parties: [],
      assessment: [],
      conclusion: [],
    })
  })

  it('gives the leader every new section, and the reporter none of them (spec 0018, AC-15)', () => {
    expect(view(leader).readsSections).toEqual([
      'description',
      'facts',
      'statements',
      'parties',
      'assessment',
      'conclusion',
    ])
    expect(view(leader).sharedSections).toEqual([])
    expect(view(leader).allowed.sections).toMatchObject({
      statements: ['addEntry', 'shareEntry'],
      parties: ['saveSection'],
      assessment: ['saveSection'],
      conclusion: ['saveSection'],
    })
    const reporterView = view(reporter)
    expect(reporterView.readsSections).toEqual(['description'])
    expect(reporterView.sharedSections).toEqual([])
    expect(reporterView.sections.map((s) => s.key)).toEqual(['description'])
    expect(reporterView.events.some((e) => e.sectionKey === 'statements')).toBe(
      false,
    )
  })

  it('shows the reporter the description but not the facts, notes or other people', () => {
    const v = view(reporter)
    expect(v.events.map((e) => e.id)).toEqual([
      created.id,
      addedReporter.id,
      description.id,
      moved.id,
    ])
    expect(v.sections.map((s) => s.key)).toEqual(['description'])
    expect(v.people).toEqual([{ memberId: reporterId, role: 'reporter' }])
    // Their own events are theirs to see.
    expect(v.events[0]?.actor).toEqual({ kind: 'member', memberId: reporterId })
  })

  it('shows every share event only to those who read the whole section', () => {
    expect(view(leader).events.some((e) => e.kind === 'entry_shared')).toBe(
      true,
    )
    expect(view(affected).events.some((e) => e.kind === 'entry_shared')).toBe(
      false,
    )
  })

  it('lists what can allows, and nothing that would be refused', () => {
    expect(view(leader).allowed.case).toContain('redact')
    expect(view(leader).allowed.sections.facts).toEqual([
      'addEntry',
      'shareEntry',
    ])
    const own = view(reporter).allowed
    expect(own.case).toEqual([])
    expect(own.sections).toEqual({
      description: ['saveSection'],
      facts: [],
      statements: [],
      parties: [],
      assessment: [],
      conclusion: [],
    })
  })

  it('lists no write in a closed school', () => {
    const closed: MemberActor = { ...leader, access: 'read_only' }
    expect(view(closed).allowed).toEqual({
      case: [],
      sections: {
        description: [],
        facts: [],
        statements: [],
        parties: [],
        assessment: [],
        conclusion: [],
      },
    })
  })

  it('offers a deputy leader the audience change to team only', () => {
    const inArea = { ...state, area: 'mc' as const }
    const v = caseView(member('deputy_lead', deputyId), {
      state: inArea,
      events: [],
      shareEvents: [],
      everPersonIds: [],
    })
    expect(v.allowed.case).toContain('changeAudience')
    expect(v.allowed.case).toContain('changeClass')
    expect(v.allowed.case).not.toContain('redact')
  })
})

// Spec 0019, AC-9: a link event tells of another case, so it shows only to a viewer who sees that
// case too, as `listCaseLinks` under RLS says.
describe('caseView link events (spec 0019, AC-9)', () => {
  const followUpId = '0199a1b2-0000-7000-8000-000000000200'
  const otherId = '0199a1b2-0000-7000-8000-000000000300'
  const linked = event('link_added', leaderId, {
    body: { caseId: followUpId, kind: 'created_from' },
  })
  const unlinked = event('link_removed', leaderId, {
    body: { caseId: otherId, kind: 'related' },
  })
  const linkView = (actor: AccessActor, linkedCaseIds?: readonly string[]) =>
    caseView(actor, {
      state,
      events: [created, linked, unlinked, moved],
      shareEvents: [],
      everPersonIds: [reporterId, affectedId],
      linkedCaseIds,
    })

  it('shows a link event to a viewer who sees the other case', () => {
    expect(linkView(leader, [followUpId]).events.map((e) => e.id)).toEqual([
      created.id,
      linked.id,
      moved.id,
    ])
    expect(
      linkView(leader, [followUpId, otherId]).events.map((e) => e.id),
    ).toEqual([created.id, linked.id, unlinked.id, moved.id])
  })

  it('drops "tiltak lagt til" for the reporter, who cannot see the follow up', () => {
    const v = linkView(reporter, [])
    expect(v.events.map((e) => e.id)).toEqual([created.id, moved.id])
    expect(JSON.stringify(v)).not.toContain(followUpId)
  })

  it('drops every link event when no visible links are given', () => {
    expect(
      linkView(leader).events.some(
        (e) => e.kind === 'link_added' || e.kind === 'link_removed',
      ),
    ).toBe(false)
  })

  it('drops a link event that names no case', () => {
    const odd = event('link_added', leaderId, { body: undefined })
    const v = caseView(leader, {
      state,
      events: [odd],
      shareEvents: [],
      everPersonIds: [],
      linkedCaseIds: [followUpId],
    })
    expect(v.events).toEqual([])
  })

  it('lists `link` for a leader and the owner of a closed case too, never for the reporter', () => {
    expect(view(leader).allowed.case).toContain('link')
    expect(view(reporter).allowed.case).not.toContain('link')
    const closed: CaseState = {
      ...state,
      case: { ...state.case, stage: 'closed', step: 'closed' },
    }
    expect(
      caseView(leader, {
        state: closed,
        events: [],
        shareEvents: [],
        everPersonIds: [],
      }).allowed.case,
    ).toContain('link')
  })
})

describe('sharedEntryIds', () => {
  it('lets the latest share event win', () => {
    const id = factOne.id
    expect(
      sharedEntryIds([
        { kind: 'entry_shared', entryEventId: id },
        { kind: 'entry_unshared', entryEventId: id },
        { kind: 'entry_shared', entryEventId: id },
      ]).has(id),
    ).toBe(true)
    expect(
      sharedEntryIds([
        { kind: 'entry_shared', entryEventId: id },
        { kind: 'entry_unshared', entryEventId: id },
      ]).has(id),
    ).toBe(false)
  })
})

describe('offeredActions (spec 0007, AC-14)', () => {
  const at = (stage: CaseState['case']['stage'], step: string): CaseState => ({
    ...state,
    case: { ...state.case, stage, step },
  })
  const offered = (actor: MemberActor, s: CaseState) =>
    offeredActions({ case: s.case, allowed: allowedActions(actor, s) })

  it('never offers reopen on an open case, and offers the next steps but never cancelled', () => {
    const reported = offered(leader, at('new', 'reported'))
    expect(reported.case).not.toContain('reopen')
    expect(reported.case).toContain('changeStep')
    expect(reported.case).toContain('cancel')
    expect(reported.steps).toEqual(['handling', 'closed'])
    expect(offered(leader, at('in_progress', 'handling')).steps).toEqual([
      'closed',
    ])
  })

  it('offers only reopen on a closed or cancelled case', () => {
    for (const s of [at('closed', 'closed'), at('cancelled', 'cancelled')]) {
      const o = offered(leader, s)
      expect(o.case).toEqual(['reopen'])
      expect(o.steps).toEqual([])
      expect(Object.values(o.sections).flat()).toEqual([])
    }
  })

  it('gives a reporting teacher no step, owner or severity actions, only their description', () => {
    const o = offered(reporter, at('new', 'reported'))
    expect(o.case).toEqual([])
    expect(o.steps).toEqual([])
    expect(o.sections.description).toEqual(['saveSection'])
    expect(offered(reporter, at('closed', 'closed')).case).toEqual([])
  })
})
