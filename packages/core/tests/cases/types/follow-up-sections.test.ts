import { describe, expect, it } from 'vitest'
import type { MemberActor } from '../../../src/access/actor.ts'
import { can } from '../../../src/access/can.ts'
import { caseTarget } from '../../../src/access/case.ts'
import { caseView } from '../../../src/access/view.ts'
import {
  addEntry,
  type CaseContext,
  type CaseState,
} from '../../../src/cases/case.ts'
import { saveFollowUpDocument } from '../../../src/cases/flows.ts'
import {
  followUpDescriptionFormFor,
  subtasksForm,
} from '../../../src/cases/forms.ts'
import {
  followUp,
  maxFollowUpSubtasks,
  subtaskOverdue,
} from '../../../src/cases/types/follow-up.ts'
import type { MemberRole } from '../../../src/tenancy/values.ts'

const leaderId = '0199a1b2-0000-7000-8000-00000000000a'
const ownerId = '0199a1b2-0000-7000-8000-00000000000b'
const controllerId = '0199a1b2-0000-7000-8000-00000000000c'
const affectedId = '0199a1b2-0000-7000-8000-00000000000e'
const otherId = '0199a1b2-0000-7000-8000-00000000000f'
const caseId = '0199a1b2-0000-7000-8000-000000000100'
const a = '0199a1b2-0000-7000-8000-0000000000a1'
const b = '0199a1b2-0000-7000-8000-0000000000b2'
const c = '0199a1b2-0000-7000-8000-0000000000c3'

function member(role: MemberRole, memberId: string): MemberActor {
  return { kind: 'member', memberId, role, access: 'full', deputyAreas: [] }
}

const leader = member('faglig_leder', leaderId)
const owner = member('teacher', ownerId)
const controller = member('teacher', controllerId)
const affected = member('teacher', affectedId)
const other = member('teacher', otherId)

// 23:30 on 3 October in UTC is already Sunday 4 October in Oslo.
const now = new Date('2026-10-03T23:30:00Z')
const today = '2026-10-04'
const ctx: CaseContext = { now, actor: { kind: 'member', memberId: ownerId } }

function state(
  sections: CaseState['sections'] = [],
  stage: CaseState['case']['stage'] = 'in_progress',
): CaseState {
  return {
    case: {
      id: caseId,
      type: 'follow_up',
      number: 3,
      title: 'Veiledning i speilrutiner',
      stage,
      step: stage === 'closed' ? 'closed' : 'in_progress',
      severity: undefined,
      ownerMemberId: ownerId,
      classCode: undefined,
      dueOn: '2026-10-20',
      category: undefined,
      closedAt: undefined,
      audience: 'standard',
      version: 2,
    },
    area: undefined,
    sections,
    people: [
      { memberId: leaderId, role: 'reporter' },
      { memberId: affectedId, role: 'affected' },
      { memberId: controllerId, role: 'controller' },
    ],
  }
}

const saved = (items: readonly Record<string, unknown>[], version = 4) =>
  state([{ key: 'subtasks', content: { items }, version }])

function subtasks(
  s: CaseState,
  items: readonly Record<string, unknown>[],
  expectedVersion?: number,
) {
  return saveFollowUpDocument(
    s,
    { key: 'subtasks', content: { items }, expectedVersion },
    ctx,
  )
}

describe('the follow up sections (spec 0019, AC-3)', () => {
  it('declares description, subtasks and progress', () => {
    expect(Object.keys(followUp.sections)).toEqual([
      'description',
      'subtasks',
      'progress',
    ])
    expect(followUp.sections.progress.kind).toBe('entries')
    expect(followUp.sections.progress.shareTo).toBeUndefined()
  })

  it('lets the leader, owner, affected teacher and controller read all three, nobody else', () => {
    const reads = (actor: MemberActor) =>
      caseView(actor, {
        state: state(),
        events: [],
        shareEvents: [],
        everPersonIds: [],
      }).readsSections
    for (const actor of [leader, owner, affected, controller]) {
      expect(reads(actor), actor.memberId).toEqual([
        'description',
        'subtasks',
        'progress',
      ])
    }
    expect(reads(other)).toEqual([])
  })

  it('lets the leader and owner write the description and subtasks, and the controller only progress', () => {
    const target = caseTarget(state())
    const save = (actor: MemberActor, section: string) =>
      can(actor, { kind: 'case', target, key: 'saveSection', section }).ok
    const add = (actor: MemberActor) =>
      can(actor, {
        kind: 'case',
        target,
        key: 'addEntry',
        section: 'progress',
      }).ok
    for (const section of ['description', 'subtasks']) {
      expect(save(leader, section), section).toBe(true)
      expect(save(owner, section), section).toBe(true)
      expect(save(controller, section), section).toBe(false)
      expect(save(affected, section), section).toBe(false)
    }
    expect(add(leader)).toBe(true)
    expect(add(owner)).toBe(true)
    expect(add(controller)).toBe(true)
    expect(add(affected)).toBe(false)
  })

  it('saves a description, refusing a found date after today in Oslo', () => {
    const saved = saveFollowUpDocument(
      state(),
      {
        key: 'description',
        content: { text: ' Øv på speil ', foundOn: today },
      },
      ctx,
    )
    expect(saved.ok && saved.value.sections?.[0]).toEqual({
      key: 'description',
      content: { text: 'Øv på speil', foundOn: today },
      expectedVersion: undefined,
    })
    expect(
      saveFollowUpDocument(
        state(),
        {
          key: 'description',
          content: { text: 'Øv', foundOn: '2026-10-05' },
        },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'date_in_future' })
    expect(
      saveFollowUpDocument(
        state(),
        { key: 'description', content: { text: ' ' } },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'invalid_content' })
  })

  it('adds a progress entry and refuses one on a closed follow up', () => {
    const added = addEntry(
      state(),
      { id: a, key: 'progress', content: { text: 'Første økt holdt' } },
      ctx,
    )
    expect(added.ok && added.value.events[0]).toMatchObject({
      kind: 'entry_added',
      sectionKey: 'progress',
      body: { content: { text: 'Første økt holdt' } },
    })
    expect(
      addEntry(
        state([], 'closed'),
        { id: a, key: 'progress', content: { text: 'x' } },
        ctx,
      ),
    ).toEqual({ ok: false, error: 'case_frozen' })
  })
})

describe('subtasks (AC-4)', () => {
  it('sets doneOn to today in Oslo from the server clock, never from the client', () => {
    const ticked = subtasks(
      saved([{ id: a, text: 'Les rutinen' }]),
      [{ id: a, text: 'Les rutinen', done: true, doneOn: '2020-01-01' }],
      4,
    )
    expect(ticked.ok && ticked.value.sections?.[0]).toEqual({
      key: 'subtasks',
      content: { items: [{ id: a, text: 'Les rutinen', doneOn: today }] },
      expectedVersion: 4,
    })
    expect(ticked.ok && ticked.value.events[0]?.kind).toBe('section_saved')
  })

  it('makes a repeated tick an empty change, whatever version it sends', () => {
    const done = saved([{ id: a, text: 'Les rutinen', doneOn: '2026-10-01' }])
    expect(
      subtasks(done, [{ id: a, text: 'Les rutinen', done: true }], 1),
    ).toEqual({ ok: true, value: { events: [] } })
  })

  it('keeps the first done date of an item already done, and clears it on untick', () => {
    const s = saved([
      { id: a, text: 'Les rutinen', doneOn: '2026-10-01' },
      { id: b, text: 'Øv i bilen' },
    ])
    const tickB = subtasks(
      s,
      [
        { id: a, text: 'Les rutinen', done: true },
        { id: b, text: 'Øv i bilen', done: true },
      ],
      4,
    )
    expect(tickB.ok && tickB.value.sections?.[0]?.content).toEqual({
      items: [
        { id: a, text: 'Les rutinen', doneOn: '2026-10-01' },
        { id: b, text: 'Øv i bilen', doneOn: today },
      ],
    })
    const untick = subtasks(
      s,
      [
        { id: a, text: 'Les rutinen', done: false },
        { id: b, text: 'Øv i bilen', done: false },
      ],
      4,
    )
    expect(untick.ok && untick.value.sections?.[0]?.content).toEqual({
      items: [
        { id: a, text: 'Les rutinen' },
        { id: b, text: 'Øv i bilen' },
      ],
    })
  })

  it('lets the list shrink and be reordered, each id keeping its own state', () => {
    const s = saved([
      { id: a, text: 'Les rutinen', doneOn: '2026-10-01' },
      { id: b, text: 'Øv i bilen', dueOn: '2026-10-10' },
      { id: c, text: 'Skriv kort' },
    ])
    const moved = subtasks(
      s,
      [
        { id: b, text: 'Øv i bilen', dueOn: '2026-10-10', done: false },
        { id: a, text: 'Les rutinen', done: true },
      ],
      4,
    )
    expect(moved.ok && moved.value.sections?.[0]?.content).toEqual({
      items: [
        { id: b, text: 'Øv i bilen', dueOn: '2026-10-10' },
        { id: a, text: 'Les rutinen', doneOn: '2026-10-01' },
      ],
    })
    // An emptied list is a save too.
    const emptied = subtasks(s, [], 4)
    expect(emptied.ok && emptied.value.sections?.[0]?.content).toEqual({
      items: [],
    })
  })

  it('saves the first list with no version, and an empty first list as nothing', () => {
    const first = subtasks(state(), [{ id: a, text: 'Les', done: false }])
    expect(
      first.ok && first.value.sections?.[0]?.expectedVersion,
    ).toBeUndefined()
    expect(subtasks(state(), [])).toEqual({ ok: true, value: { events: [] } })
  })

  it('refuses more than 30, a repeated id, a bad id, a missing done and a closed case', () => {
    const many = Array.from({ length: maxFollowUpSubtasks + 1 }, (_, i) => ({
      id: `0199a1b2-0000-7000-8000-${String(i).padStart(12, '0')}`,
      text: `Oppgave ${i}`,
      done: false,
    }))
    const invalid = { ok: false, error: 'invalid_content' }
    expect(subtasks(state(), many)).toEqual(invalid)
    expect(subtasks(state(), many.slice(0, 30)).ok).toBe(true)
    expect(
      subtasks(state(), [
        { id: a, text: 'x', done: false },
        { id: a, text: 'y', done: false },
      ]),
    ).toEqual(invalid)
    expect(subtasks(state(), [{ id: 'x', text: 'x', done: false }])).toEqual(
      invalid,
    )
    expect(subtasks(state(), [{ id: a, text: 'x' }])).toEqual(invalid)
    expect(
      subtasks(state(), [{ id: a, text: 'x'.repeat(201), done: false }]),
    ).toEqual(invalid)
    expect(
      subtasks(state([], 'closed'), [{ id: a, text: 'x', done: true }]),
    ).toEqual({ ok: false, error: 'case_frozen' })
  })

  it('shows "Forfalt" for a past due date only while not done', () => {
    expect(subtaskOverdue({ dueOn: '2026-10-03' }, today)).toBe(true)
    expect(subtaskOverdue({ dueOn: today }, today)).toBe(false)
    expect(
      subtaskOverdue({ dueOn: '2026-10-03', doneOn: '2026-10-03' }, today),
    ).toBe(false)
    expect(subtaskOverdue({}, today)).toBe(false)
  })
})

describe('the follow up section forms', () => {
  it('refuses a found date after today and a blank text', () => {
    const form = followUpDescriptionFormFor(today)
    expect(form.safeParse({ text: 'x', foundOn: '' }).success).toBe(true)
    expect(form.safeParse({ text: 'x', foundOn: '2026-10-05' }).success).toBe(
      false,
    )
    expect(form.safeParse({ text: '', foundOn: '' }).success).toBe(false)
  })

  it('takes an empty due date as none on a subtask row', () => {
    expect(
      subtasksForm.parse({
        items: [{ id: a, text: ' Les ', dueOn: '', done: false }],
      }),
    ).toEqual({
      items: [{ id: a, text: 'Les', dueOn: undefined, done: false }],
    })
  })
})
