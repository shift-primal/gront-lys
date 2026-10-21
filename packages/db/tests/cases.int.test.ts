import { randomUUID } from 'node:crypto'
import {
  addEntry,
  addNote,
  addPerson,
  type CaseChange,
  type CaseContext,
  type CaseState,
  cancel,
  changeFields,
  changeStep,
  createCase,
  redact,
  removePerson,
  reopen,
  saveSection,
} from '@gront-lys/core/cases'
import { ok, type Result } from '@gront-lys/core/result'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  type CaseActionInput,
  createCaseRecord,
  listCaseEvents,
  loadCase,
  type Replay,
  redactEvent,
  updateCase,
} from '../src/cases.ts'
import { caseEvent, caseFile } from '../src/schema/index.ts'
import { accessActor, withSchool, withSchoolJob } from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  sqlState,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

describe.skipIf(!testEnv)('case spine on the app role', () => {
  let dbs: TestDbs
  let fx: Fixture
  let a: { id: string; slug: string }
  let b: { id: string; slug: string }
  let leaderUser: string
  let leader: string
  let teacherUser: string
  let teacher: string
  let otherUser: string

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    a = await fx.school()
    b = await fx.school()
    leaderUser = await fx.user()
    leader = await fx.member({
      schoolId: a.id,
      userId: leaderUser,
      role: 'faglig_leder',
    })
    teacherUser = await fx.user()
    teacher = await fx.member({ schoolId: a.id, userId: teacherUser })
    otherUser = await fx.user()
    await fx.member({ schoolId: b.id, userId: otherUser, role: 'faglig_leder' })
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function ctx(memberId: string): CaseContext {
    return { now: new Date(), actor: { kind: 'member', memberId } }
  }

  function inSchool<T>(
    userId: string,
    slug: string,
    fn: Parameters<typeof withSchool<T>>[2],
  ) {
    return withSchool(dbs.app.db, { userId, slug }, fn)
  }

  async function newestEventId(caseId: string): Promise<string> {
    const { rows } = await dbs.owner.query<{ id: string }>(
      'select id from case_event where case_id = $1 order by created_at desc, id desc limit 1',
      [caseId],
    )
    if (!rows[0]) throw new Error('a case without events')
    return rows[0].id
  }

  // What a form does: it carries the newest event it loaded. These tests mostly run as the
  // faglig leder, who passes every declared action, and canChange still checks what the
  // change really does; the permission tests declare their action.
  async function update<E>(
    userId: string,
    caseId: string,
    act: (state: CaseState, actor: CaseContext) => Result<CaseChange, E>,
    extra: {
      seenEventId?: string
      replay?: Replay
      action?: CaseActionInput
    } = {},
  ) {
    const seenEventId = extra.seenEventId ?? (await newestEventId(caseId))
    return inSchool(userId, a.slug, (tx, scope) =>
      updateCase(tx, {
        caseId,
        seenEventId,
        replay: extra.replay,
        actor: accessActor(scope),
        action: extra.action ?? { key: 'changeStep' },
        act: (state) => act(state, ctx(scope.memberId)),
      }),
    )
  }

  function report(userId: string, slug: string, title: string) {
    const id = randomUUID()
    return inSchool(userId, slug, (tx, scope) =>
      createCaseRecord(tx, {
        id,
        actor: accessActor(scope),
        type: 'deviation',
        build: () =>
          createCase(
            {
              id,
              type: 'deviation',
              category: 'other',
              title,
              reporterMemberId: scope.memberId,
              activeLeaderId:
                scope.role === 'faglig_leder' ? scope.memberId : leader,
            },
            ctx(scope.memberId),
          ),
      }),
    )
  }

  it('creates AVV-1, moves it to handling, and keeps every step on the timeline (AC-2, AC-3, AC-15)', async () => {
    const created = await report(teacherUser, a.slug, 'Glemte speilkontroll')
    expect(created).toMatchObject({ ok: true, value: { ok: true } })
    if (!created.ok || !created.value.ok) throw new Error('create failed')
    const { caseId, number } = created.value.value
    expect(number).toBe(1)

    // The reporter reads the case but does not work it; its owner, the faglig leder, does.
    const moved = await update(leaderUser, caseId, (state, c) =>
      changeStep(
        state,
        { to: 'handling', expectedVersion: state.case.version },
        c,
      ),
    )
    expect(moved).toMatchObject({
      ok: true,
      value: {
        ok: true,
        value: { case: { step: 'handling', stage: 'in_progress', version: 2 } },
      },
    })

    const { rows } = await dbs.owner.query(
      'select kind, actor_member_id, body from case_event where case_id = $1 order by created_at, id',
      [caseId],
    )
    expect(rows).toEqual([
      {
        kind: 'created',
        actor_member_id: teacher,
        body: {
          title: 'Glemte speilkontroll',
          step: 'reported',
          category: 'other',
          ownerMemberId: leader,
          audience: 'standard',
        },
      },
      {
        kind: 'step_changed',
        actor_member_id: leader,
        body: { from: 'reported', to: 'handling' },
      },
    ])

    const loaded = await inSchool(teacherUser, a.slug, (tx) =>
      loadCase(tx, { caseId }),
    )
    expect(loaded).toMatchObject({
      ok: true,
      value: {
        ok: true,
        value: {
          case: { ownerMemberId: leader, number: 1, closedAt: undefined },
          people: [{ memberId: teacher, role: 'reporter' }],
        },
      },
    })
  })

  it('numbers per school and type, so school B also starts at AVV-1 (AC-2)', async () => {
    const second = await report(leaderUser, a.slug, 'Nummer to')
    const inB = await report(otherUser, b.slug, 'Første i B')
    expect(second).toMatchObject({ value: { value: { number: 2 } } })
    expect(inB).toMatchObject({ value: { value: { number: 1 } } })
  })

  it('hides every case row of school A inside school B (AC-12)', async () => {
    const seen = await inSchool(otherUser, b.slug, async (tx) => {
      const cases = await tx
        .select({ school: caseFile.schoolId })
        .from(caseFile)
      const events = await tx
        .select({ school: caseEvent.schoolId })
        .from(caseEvent)
      return [...cases, ...events].filter((r) => r.school === a.id)
    })
    expect(seen).toEqual({ ok: true, value: [] })
  })

  it('refuses any UPDATE of an event, on the app role and the owner, and DELETE on the app role (AC-7)', async () => {
    const [event] = (
      await dbs.owner.query<{ id: string }>(
        'select id from case_event where school_id = $1 limit 1',
        [a.id],
      )
    ).rows
    if (!event) throw new Error('no event')

    const asApp = (query: ReturnType<typeof sql>) =>
      sqlState(inSchool(leaderUser, a.slug, (tx) => tx.execute(query)))
    // The trigger refuses what the column grants let through; kind and case_id have no grant.
    expect(
      await asApp(
        sql`update case_event set body = '{}' where id = ${event.id}`,
      ),
    ).toBe('23514')
    expect(
      await asApp(
        sql`update case_event set kind = 'note_added' where id = ${event.id}`,
      ),
    ).toBe('42501')
    expect(
      await asApp(sql`delete from case_event where id = ${event.id}`),
    ).toBe('42501')

    for (const set of [
      "body = '{}'",
      "kind = 'note_added'",
      'case_id = uuidv7()',
      // A redaction that also changes the kind is not exactly a redaction.
      `redacted_at = now(), redacted_by_member_id = '${leader}', redaction_reason = 'x', reason = null, body = null, kind = 'note_added'`,
    ]) {
      const owner = await sqlState(
        dbs.owner.query(`update case_event set ${set} where id = $1`, [
          event.id,
        ]),
      )
      expect(owner).toBe('23514')
    }
  })

  it('rejects a (type, step, stage) the registry does not list and a closed_at out of step (AC-4)', async () => {
    const insert = (step: string, stage: string, closedAt: string | null) =>
      sqlState(
        dbs.owner.query(
          `insert into case_file (school_id, type, number, title, stage, step, owner_member_id, closed_at, audience)
           values ($1, 'deviation', 999, 'x', $2, $3, $4, $5, 'standard')`,
          [a.id, stage, step, leader, closedAt],
        ),
      )
    expect(await insert('handling', 'new', null)).toBe('23514')
    expect(await insert('closed', 'closed', null)).toBe('23514')
  })

  it('rejects a category the registry does not list for the type (spec 0018, AC-1)', async () => {
    const insert = (category: string) =>
      sqlState(
        dbs.owner.query(
          `insert into case_file (school_id, type, number, title, stage, step, owner_member_id, audience, category)
           values ($1, 'deviation', 998, 'x', 'new', 'reported', $2, 'standard', $3)`,
          [a.id, leader, category],
        ),
      )
    expect(await insert('unknown')).toBe('23514')
    expect(await insert('other_type_key')).toBe('23514')
    const listed = await dbs.owner.query(
      `insert into case_file (school_id, type, number, title, stage, step, owner_member_id, audience, category)
       values ($1, 'deviation', 998, 'x', 'new', 'reported', $2, 'standard', 'near_miss') returning id`,
      [a.id, leader],
    )
    expect(listed.rowCount).toBe(1)
    await dbs.owner.query('delete from case_file where id = $1', [
      listed.rows[0]?.id,
    ])
  })

  it('lets a leader change the category on the app role, with category_changed (spec 0018, AC-1)', async () => {
    const created = await report(teacherUser, a.slug, 'Kategori')
    if (!created.ok || !created.value.ok) throw new Error('create failed')
    const { caseId } = created.value.value
    const changed = await update(
      leaderUser,
      caseId,
      (state, c) =>
        changeFields(
          state,
          { expectedVersion: state.case.version, category: 'near_miss' },
          c,
        ),
      { action: { key: 'changeFields', fields: ['category'] } },
    )
    expect(changed).toMatchObject({
      ok: true,
      value: { ok: true, value: { case: { category: 'near_miss' } } },
    })
    const refused = await update(
      teacherUser,
      caseId,
      (state, c) =>
        changeFields(
          state,
          { expectedVersion: state.case.version, category: 'equipment' },
          c,
        ),
      { action: { key: 'changeFields', fields: ['category'] } },
    )
    expect(refused).toMatchObject({
      ok: true,
      value: { ok: false, error: 'forbidden' },
    })
    const { rows } = await dbs.owner.query(
      `select body from case_event where case_id = $1 and kind = 'category_changed'`,
      [caseId],
    )
    expect(rows).toEqual([{ body: { from: 'other', to: 'near_miss' } }])
  })

  it('refuses a system event with a member id and a member event without one (AC-16)', async () => {
    const [row] = (
      await dbs.owner.query<{ id: string }>(
        'select id from case_file where school_id = $1 limit 1',
        [a.id],
      )
    ).rows
    const insert = (actorKind: string, actorMemberId: string | null) =>
      sqlState(
        dbs.owner.query(
          `insert into case_event (school_id, case_id, kind, actor_kind, actor_member_id, body)
           values ($1, $2, 'note_added', $3, $4, '{"text":"x"}')`,
          [a.id, row?.id, actorKind, actorMemberId],
        ),
      )
    expect(await insert('system', leader)).toBe('23514')
    expect(await insert('member', null)).toBe('23514')
  })

  it('closes, reopens with a reason and cancels, with closed_at in step each time (AC-5, AC-6)', async () => {
    const created = await report(leaderUser, a.slug, 'Syklus')
    if (!created.ok || !created.value.ok) throw new Error('create failed')
    const { caseId } = created.value.value
    const act = (fn: (s: CaseState) => Result<CaseChange, unknown>) =>
      update(leaderUser, caseId, (s) => fn(s))
    const closed = await act((s) =>
      changeStep(
        s,
        { to: 'closed', expectedVersion: s.case.version, reason: 'Dobbel' },
        ctx(leader),
      ),
    )
    expect(closed).toMatchObject({
      value: {
        value: { case: { stage: 'closed', closedAt: expect.any(Date) } },
      },
    })
    const frozen = await act((s) =>
      cancel(s, { expectedVersion: s.case.version, reason: 'x' }, ctx(leader)),
    )
    expect(frozen).toEqual({
      ok: true,
      value: { ok: false, error: 'case_frozen' },
    })

    const reopened = await act((s) =>
      reopen(
        s,
        { expectedVersion: s.case.version, reason: 'Ny info' },
        ctx(leader),
      ),
    )
    expect(reopened).toMatchObject({
      value: { value: { case: { step: 'handling', closedAt: undefined } } },
    })
    const cancelled = await act((s) =>
      cancel(
        s,
        { expectedVersion: s.case.version, reason: 'Duplikat' },
        ctx(leader),
      ),
    )
    expect(cancelled).toMatchObject({
      value: {
        value: { case: { stage: 'cancelled', closedAt: expect.any(Date) } },
      },
    })

    const { rows } = await dbs.owner.query(
      'select kind, reason from case_event where case_id = $1 order by created_at, id',
      [caseId],
    )
    expect(rows).toEqual([
      { kind: 'created', reason: null },
      { kind: 'closed', reason: 'Dobbel' },
      { kind: 'reopened', reason: 'Ny info' },
      { kind: 'cancelled', reason: 'Duplikat' },
    ])
  })

  it('rejects a cancelled, reopened or due_changed event without a reason (AC-5)', async () => {
    const [row] = (
      await dbs.owner.query<{ id: string }>(
        'select id from case_file where school_id = $1 limit 1',
        [a.id],
      )
    ).rows
    for (const kind of ['cancelled', 'reopened', 'due_changed']) {
      const state = await sqlState(
        dbs.owner.query(
          `insert into case_event (school_id, case_id, kind, actor_kind, actor_member_id, body)
           values ($1, $2, $3, 'member', $4, '{"from":"a","to":"b"}')`,
          [a.id, row?.id, kind, leader],
        ),
      )
      expect(state).toBe('23514')
    }
    // A due date core derived (spec 0021, AC-5) carries the marker in its body and no reason.
    await dbs.owner.query(
      `insert into case_event (school_id, case_id, kind, actor_kind, actor_member_id, body)
       values ($1, $2, 'due_changed', 'member', $3, '{"from":"2026-10-05","derived":true}')`,
      [a.id, row?.id, leader],
    )
    expect(
      await sqlState(
        dbs.owner.query(
          `insert into case_event (school_id, case_id, kind, actor_kind, actor_member_id, body)
           values ($1, $2, 'due_changed', 'member', $3, '{"from":"a","derived":"yes"}')`,
          [a.id, row?.id, leader],
        ),
      ),
    ).toBe('23514')
  })

  async function newCase(title: string): Promise<string> {
    const created = await report(leaderUser, a.slug, title)
    if (!created.ok || !created.value.ok) throw new Error('create failed')
    return created.value.value.caseId
  }

  async function kinds(caseId: string): Promise<string[]> {
    const { rows } = await dbs.owner.query<{ kind: string }>(
      'select kind from case_event where case_id = $1 order by created_at, id',
      [caseId],
    )
    return rows.map((r) => r.kind)
  }

  it('saves a document section with its own version, and stales only a save of that section (AC-9, AC-10)', async () => {
    const caseId = await newCase('Seksjoner')
    const save = (text: string, expectedVersion?: number) =>
      update(leaderUser, caseId, (s, c) =>
        saveSection(
          s,
          { key: 'description', content: { text }, expectedVersion },
          c,
        ),
      )

    expect(await save('Første')).toMatchObject({
      value: { value: { sections: [{ key: 'description', version: 1 }] } },
    })
    const seen = await newestEventId(caseId)
    expect(await save('Andre', 1)).toMatchObject({
      value: {
        value: { sections: [{ version: 2, content: { text: 'Andre' } }] },
      },
    })
    await update(leaderUser, caseId, (s, c) =>
      addNote(s, { id: randomUUID(), text: 'Notat' }, c),
    )

    const lost = await update(
      leaderUser,
      caseId,
      (s, c) =>
        saveSection(
          s,
          {
            key: 'description',
            content: { text: 'Tredje' },
            expectedVersion: 1,
          },
          c,
        ),
      { seenEventId: seen },
    )
    expect(lost).toMatchObject({
      value: {
        ok: false,
        error: {
          stale: {
            current: { sections: [{ version: 2 }] },
            events: [{ kind: 'section_saved' }, { kind: 'note_added' }],
          },
        },
      },
    })
    const spine = await update(leaderUser, caseId, (s, c) =>
      changeStep(s, { to: 'handling', expectedVersion: 1 }, c),
    )
    expect(spine).toMatchObject({ value: { ok: true } })
    expect(await kinds(caseId)).toEqual([
      'created',
      'section_saved',
      'section_saved',
      'note_added',
      'step_changed',
    ])
  })

  it('refuses unknown sections, the wrong kind, bad content, and a correction of something that is not an entry (AC-9)', async () => {
    const caseId = await newCase('Fakta')
    const entry = (content: unknown, key = 'facts', correctsEventId?: string) =>
      inSchool(leaderUser, a.slug, async (tx, scope) => {
        const events = await listCaseEvents(tx, { caseId })
        const corrected = events.find((e) => e.id === correctsEventId)
        return updateCase(tx, {
          caseId,
          seenEventId: events.at(-1)?.id ?? '',
          actor: accessActor(scope),
          action: { key: 'addEntry', section: key },
          act: (s) =>
            addEntry(
              s,
              { id: randomUUID(), key, content, correctsEventId, corrected },
              ctx(scope.memberId),
            ),
        })
      })
    const errorOf = async (p: ReturnType<typeof entry>) => {
      const r = await p
      return r.ok && !r.value.ok ? r.value.error : 'ok'
    }

    expect(await errorOf(entry({ text: 'Fakta 1' }))).toBe('ok')
    const [, first] = (
      await dbs.owner.query<{ id: string }>(
        'select id from case_event where case_id = $1 order by created_at, id',
        [caseId],
      )
    ).rows
    const [created] = (
      await dbs.owner.query<{ id: string }>(
        "select id from case_event where case_id = $1 and kind = 'created'",
        [caseId],
      )
    ).rows
    expect(await errorOf(entry({ text: 'Rettet' }, 'facts', first?.id))).toBe(
      'ok',
    )
    expect(await errorOf(entry({ text: 'x' }, 'facts', created?.id))).toBe(
      'invalid_correction',
    )
    expect(await errorOf(entry({ text: 'x' }, 'nope'))).toBe('unknown_section')
    expect(await errorOf(entry({ text: 'x' }, 'description'))).toBe(
      'wrong_section_kind',
    )
    expect(await errorOf(entry({ text: '' }))).toBe('invalid_content')
  })

  it('adds and removes people with an event each, and keeps the reporter (AC-13, AC-19)', async () => {
    const caseId = await newCase('Personer')
    const person = (
      fn: typeof addPerson | typeof removePerson,
      memberId: string,
      role: 'affected' | 'reporter',
    ) =>
      update(leaderUser, caseId, (s, c) =>
        fn(s, { memberId, role, member: { status: 'active' } }, c),
      )

    expect(await person(addPerson, teacher, 'affected')).toMatchObject({
      value: { ok: true },
    })
    expect(await person(addPerson, teacher, 'affected')).toMatchObject({
      value: { ok: true },
    })
    expect(await person(removePerson, leader, 'reporter')).toMatchObject({
      value: { ok: false, error: 'reporter_fixed' },
    })
    expect(await person(removePerson, teacher, 'affected')).toMatchObject({
      value: { ok: true },
    })
    expect(await person(removePerson, teacher, 'affected')).toMatchObject({
      value: { ok: false, error: 'person_not_found' },
    })
    expect(await kinds(caseId)).toEqual([
      'created',
      'person_added',
      'person_removed',
    ])
    const { rows } = await dbs.owner.query(
      'select member_id, role from case_person where case_id = $1',
      [caseId],
    )
    expect(rows).toEqual([{ member_id: leader, role: 'reporter' }])
  })

  it('answers a repeated create or note with the first result, and a reused id with id_conflict (AC-11)', async () => {
    const id = randomUUID()
    const create = () =>
      inSchool(leaderUser, a.slug, (tx, scope) =>
        createCaseRecord(tx, {
          id,
          actor: accessActor(scope),
          type: 'deviation',
          build: () =>
            createCase(
              {
                reporterMemberId: scope.memberId,
                id,
                type: 'deviation',
                category: 'other',
                title: 'Dobbelt',
                activeLeaderId: leader,
              },
              ctx(scope.memberId),
            ),
        }),
      )
    const first = await create()
    const again = await create()
    expect(again).toEqual({
      ok: true,
      value: {
        ok: true,
        value: {
          caseId: id,
          number: first.ok && first.value.ok ? first.value.value.number : -1,
          replayed: true,
        },
      },
    })

    const noteId = randomUUID()
    const note = (caseId: string) =>
      update(
        leaderUser,
        caseId,
        (s, c) => addNote(s, { id: noteId, text: 'Én gang' }, c),
        { replay: { id: noteId, kind: 'note_added' } },
      )
    expect(await note(id)).toMatchObject({
      value: { value: { replayed: false } },
    })
    await update(leaderUser, id, (s, c) =>
      changeStep(
        s,
        { to: 'closed', expectedVersion: s.case.version, reason: 'Dobbel' },
        c,
      ),
    )
    expect(await note(id)).toMatchObject({
      value: { value: { replayed: true } },
    })
    const other = await newCase('Annen sak')
    expect(await note(other)).toMatchObject({
      value: { ok: false, error: 'id_conflict' },
    })
    expect(await kinds(id)).toEqual(['created', 'note_added', 'closed'])
  })

  it('writes nothing of a change whose event id is taken, not even the section saved before it (issue 164)', async () => {
    const taken = randomUUID()
    const first = await newCase('Første med id')
    await update(leaderUser, first, (s, c) =>
      addNote(s, { id: taken, text: 'Tok id-en' }, c),
    )
    const caseId = await newCase('Halv endring')
    const half = await update(leaderUser, caseId, (s, c) => {
      const saved = saveSection(
        s,
        { key: 'description', content: { text: 'Skal ikke bli' } },
        c,
      )
      const note = addNote(s, { id: taken, text: 'Samme id' }, c)
      if (!saved.ok || !note.ok) throw new Error('core refused')
      return ok({
        sections: saved.value.sections,
        events: [...saved.value.events, ...note.value.events],
      })
    })
    expect(half).toMatchObject({ value: { ok: false, error: 'id_conflict' } })
    const { rows } = await dbs.owner.query(
      'select 1 from case_section where case_id = $1',
      [caseId],
    )
    expect(rows).toEqual([])
    expect(await kinds(caseId)).toEqual(['created'])
  })

  it('gives id_conflict for an id already used in another school (AC-11)', async () => {
    const created = await report(otherUser, b.slug, 'I skole B')
    if (!created.ok || !created.value.ok) throw new Error('create failed')
    const id = created.value.value.caseId
    const reused = await inSchool(leaderUser, a.slug, (tx, scope) =>
      createCaseRecord(tx, {
        id,
        actor: accessActor(scope),
        type: 'deviation',
        build: () =>
          createCase(
            {
              reporterMemberId: scope.memberId,
              id,
              type: 'deviation',
              category: 'other',
              title: 'Samme id',
              activeLeaderId: leader,
            },
            ctx(scope.memberId),
          ),
      }),
    )
    expect(reused).toEqual({
      ok: true,
      value: { ok: false, error: 'id_conflict' },
    })
  })

  it('runs two identical creates at once into one case and one number (AC-2, AC-11)', async () => {
    const id = randomUUID()
    const create = () =>
      inSchool(leaderUser, a.slug, (tx, scope) =>
        createCaseRecord(tx, {
          id,
          actor: accessActor(scope),
          type: 'deviation',
          build: () =>
            createCase(
              {
                reporterMemberId: scope.memberId,
                id,
                type: 'deviation',
                category: 'other',
                title: 'Samtidig',
                activeLeaderId: leader,
              },
              ctx(scope.memberId),
            ),
        }),
      )
    const results = await Promise.all([create(), create()])
    const numbers = results.map((r) =>
      r.ok && r.value.ok ? r.value.value.number : -1,
    )
    expect(numbers[0]).toBe(numbers[1])
    expect(
      results.map((r) => r.ok && r.value.ok && r.value.value.replayed).sort(),
    ).toEqual([false, true])
    const next = await report(leaderUser, a.slug, 'Etter')
    expect(next).toMatchObject({
      value: { value: { number: (numbers[0] ?? 0) + 1 } },
    })
  })

  it('takes no number for a refused create (AC-2)', async () => {
    const before = await report(leaderUser, a.slug, 'Før')
    const refused = await inSchool(leaderUser, a.slug, (tx, scope) => {
      const id = randomUUID()
      return createCaseRecord(tx, {
        id,
        actor: accessActor(scope),
        type: 'deviation',
        build: () =>
          createCase(
            {
              reporterMemberId: scope.memberId,
              id,
              type: 'deviation',
              category: 'other',
              title: 'Nei',
              ownerMemberId: teacher,
              owner: { status: 'deactivated' },
            },
            ctx(scope.memberId),
          ),
      })
    })
    expect(refused).toEqual({
      ok: true,
      value: { ok: false, error: 'owner_not_active' },
    })
    const after = await report(leaderUser, a.slug, 'Etter')
    const n = (r: typeof before) =>
      r.ok && r.value.ok ? r.value.value.number : -1
    expect(n(after)).toBe(n(before) + 1)
  })

  it('lets one of two first saves win and gives the other stale (AC-10)', async () => {
    const caseId = await newCase('Kappløp')
    const seen = await newestEventId(caseId)
    const save = (text: string) =>
      update(
        leaderUser,
        caseId,
        (s, c) => saveSection(s, { key: 'description', content: { text } }, c),
        {
          seenEventId: seen,
        },
      )
    const results = await Promise.all([save('A'), save('B')])
    expect(results.map((r) => r.ok && r.value.ok).sort()).toEqual([false, true])
    expect(await kinds(caseId)).toEqual(['created', 'section_saved'])
  })

  it('makes a note wait for a close in progress and then refuses it with case_frozen (AC-10)', async () => {
    const caseId = await newCase('Lås')
    const seenEventId = await newestEventId(caseId)
    let release: () => void = () => {}
    const held = new Promise<void>((r) => {
      release = r
    })
    const closing = inSchool(leaderUser, a.slug, async (tx, scope) => {
      const r = await updateCase(tx, {
        caseId,
        seenEventId,
        actor: accessActor(scope),
        action: { key: 'changeStep' },
        act: (s) =>
          changeStep(
            s,
            {
              to: 'closed',
              expectedVersion: s.case.version,
              reason: 'Dobbel',
            },
            ctx(scope.memberId),
          ),
      })
      await held
      return r
    })
    await new Promise((r) => setTimeout(r, 300))
    const noting = update(
      leaderUser,
      caseId,
      (s, c) => addNote(s, { id: randomUUID(), text: 'Sent' }, c),
      {
        seenEventId,
      },
    )
    await new Promise((r) => setTimeout(r, 300))
    release()
    expect(await closing).toMatchObject({ value: { ok: true } })
    expect(await noting).toMatchObject({
      value: { ok: false, error: 'case_frozen' },
    })
  })

  it('notifies with ids and a kind only, and nothing for a rolled back write (AC-14)', async () => {
    const caseId = await newCase('Varsel')
    const listener = await dbs.owner.connect()
    const payloads: unknown[] = []
    listener.on('notification', (n) =>
      payloads.push(JSON.parse(n.payload ?? '')),
    )
    try {
      await listener.query('listen school_events')
      await update(leaderUser, caseId, (s, c) =>
        addNote(s, { id: randomUUID(), text: 'Hei' }, c),
      )
      await inSchool(leaderUser, a.slug, async (tx, scope) => {
        const seenEventId = await newestEventId(caseId)
        await updateCase(tx, {
          caseId,
          seenEventId,
          actor: accessActor(scope),
          action: { key: 'addNote' },
          act: (s) =>
            addNote(
              s,
              { id: randomUUID(), text: 'Rulles tilbake' },
              ctx(scope.memberId),
            ),
        })
        throw new Error('roll back')
      }).catch(() => undefined)
      await new Promise((r) => setTimeout(r, 500))
    } finally {
      await listener.query('unlisten school_events')
      listener.release()
    }
    expect(payloads.filter((p) => (p as { id: string }).id === caseId)).toEqual(
      [{ schoolId: a.id, kind: 'case', id: caseId }],
    )
  })

  it('redacts a note in place with who, when and why, once, also on a closed case (AC-8)', async () => {
    const caseId = await newCase('Sladd')
    const noteId = randomUUID()
    await update(leaderUser, caseId, (s, c) =>
      addNote(s, { id: noteId, text: 'Helseopplysning' }, c),
    )
    // Closed from handling with its conclusion, so the closed event carries no reason.
    await update(leaderUser, caseId, (s, c) =>
      changeStep(s, { to: 'handling', expectedVersion: s.case.version }, c),
    )
    await update(leaderUser, caseId, (s, c) =>
      saveSection(
        s,
        {
          key: 'conclusion',
          content: { text: 'Ferdig', outcome: 'confirmed' },
        },
        c,
      ),
    )
    await update(leaderUser, caseId, (s, c) =>
      changeStep(s, { to: 'closed', expectedVersion: s.case.version }, c),
    )
    const redactAs = (
      userId: string,
      eventId: string,
      reason = 'Helsedata skrevet ved en feil',
    ) =>
      inSchool(userId, a.slug, (tx, scope) =>
        redactEvent(tx, {
          caseId,
          eventId,
          actor: accessActor(scope),
          act: (e) => redact(e, { reason }, ctx(scope.memberId)),
        }),
      )

    const done = await redactAs(leaderUser, noteId)
    expect(done).toMatchObject({
      value: {
        ok: true,
        value: {
          id: noteId,
          kind: 'note_added',
          body: undefined,
          redaction: {
            byMemberId: leader,
            reason: 'Helsedata skrevet ved en feil',
          },
        },
      },
    })
    expect(await redactAs(leaderUser, noteId)).toMatchObject({
      value: { ok: false, error: 'already_redacted' },
    })
    expect(await kinds(caseId)).toEqual([
      'created',
      'note_added',
      'step_changed',
      'section_saved',
      'closed',
    ])

    const [closed] = (
      await dbs.owner.query<{ id: string }>(
        "select id from case_event where case_id = $1 and kind = 'closed'",
        [caseId],
      )
    ).rows
    expect(await redactAs(leaderUser, closed?.id ?? '')).toMatchObject({
      value: { ok: false, error: 'not_redactable' },
    })
    const system = await inSchool(leaderUser, a.slug, (tx, scope) =>
      redactEvent(tx, {
        caseId,
        eventId: closed?.id ?? '',
        actor: accessActor(scope),
        act: (e) =>
          redact(
            e,
            { reason: 'x' },
            { now: new Date(), actor: { kind: 'system' } },
          ),
      }),
    )
    expect(system).toMatchObject({
      value: { ok: false, error: 'actor_required' },
    })
  })

  it('clears only the reason of a cancelled event and keeps its step change (AC-8)', async () => {
    const caseId = await newCase('Avlyst')
    await update(leaderUser, caseId, (s, c) =>
      cancel(s, { expectedVersion: s.case.version, reason: 'Navn på elev' }, c),
    )
    const [event] = (
      await dbs.owner.query<{ id: string }>(
        "select id from case_event where case_id = $1 and kind = 'cancelled'",
        [caseId],
      )
    ).rows
    const done = await inSchool(leaderUser, a.slug, (tx, scope) =>
      redactEvent(tx, {
        caseId,
        eventId: event?.id ?? '',
        actor: accessActor(scope),
        act: (e) =>
          redact(e, { reason: 'Elevnavn i begrunnelsen' }, ctx(scope.memberId)),
      }),
    )
    expect(done).toMatchObject({
      value: {
        value: {
          reason: undefined,
          body: { from: 'reported', to: 'cancelled' },
          redaction: { reason: 'Elevnavn i begrunnelsen' },
        },
      },
    })
  })

  it('refuses every case write in a closed school, even for its faglig leder (AC-12)', async () => {
    const closed = await fx.school('closed')
    const user = await fx.user()
    await fx.member({ schoolId: closed.id, userId: user, role: 'faglig_leder' })
    // `can` answers read_only before any write query runs (spec 0004, AC-5).
    expect(await report(user, closed.slug, 'Stengt')).toMatchObject({
      value: { ok: false, error: 'read_only' },
    })
  })

  it("rejects a case owned by another school's member, even with a correct id (AC-12)", async () => {
    const [bMember] = (
      await dbs.owner.query<{ id: string }>(
        'select id from member where school_id = $1 limit 1',
        [b.id],
      )
    ).rows
    const state = await sqlState(
      inSchool(leaderUser, a.slug, (tx, scope) => {
        const id = randomUUID()
        return createCaseRecord(tx, {
          id,
          actor: accessActor(scope),
          type: 'deviation',
          build: () =>
            createCase(
              {
                reporterMemberId: scope.memberId,
                id,
                type: 'deviation',
                category: 'other',
                title: 'Feil skole',
                ownerMemberId: bMember?.id,
                owner: { status: 'active' },
              },
              ctx(scope.memberId),
            ),
        })
      }),
    )
    expect(state).toBe('23503')
  })

  it('gives the platform role no grant on any case table (AC-12)', async () => {
    for (const table of [
      'case_file',
      'case_counter',
      'case_event',
      'case_section',
      'case_person',
    ]) {
      expect(
        await sqlState(
          dbs.platform.pool.query(`select 1 from ${table} limit 1`),
        ),
      ).toBe('42501')
    }
  })

  it('refuses a raw insert of a type the registry does not list (AC-1)', async () => {
    const state = await sqlState(
      dbs.owner.query(
        `insert into case_file (school_id, type, number, title, stage, step, owner_member_id, audience)
         values ($1, 'inspection', 1, 'x', 'new', 'planned', $2, 'standard')`,
        [a.id, leader],
      ),
    )
    expect(state).toBe('23514')
  })

  it('gives a spine change made on an old case version stale, with what changed since, and writes nothing (AC-10)', async () => {
    const caseId = await newCase('Gammel versjon')
    const seen = await newestEventId(caseId)
    await update(leaderUser, caseId, (s, c) =>
      changeStep(s, { to: 'handling', expectedVersion: 1 }, c),
    )

    const lost = await update(
      leaderUser,
      caseId,
      (s, c) => changeFields(s, { expectedVersion: 1, severity: 'high' }, c),
      { seenEventId: seen },
    )

    expect(lost).toMatchObject({
      value: {
        ok: false,
        error: {
          stale: {
            current: { case: { step: 'handling', version: 2 } },
            events: [{ kind: 'step_changed' }],
          },
        },
      },
    })
    if (
      lost.ok &&
      !lost.value.ok &&
      typeof lost.value.error === 'object' &&
      lost.value.error !== null &&
      'stale' in lost.value.error
    ) {
      expect(lost.value.error.stale.events).toHaveLength(1)
    }
    expect(await kinds(caseId)).toEqual(['created', 'step_changed'])
  })

  it('counts every event as new when the seen event is not one of this case (review finding)', async () => {
    const other = await newCase('Annen sak')
    const caseId = await newCase('Ukjent sett')
    await update(leaderUser, caseId, (s, c) =>
      changeStep(s, { to: 'handling', expectedVersion: 1 }, c),
    )
    const stale = (seenEventId: string) =>
      update(
        leaderUser,
        caseId,
        (s, c) => changeFields(s, { expectedVersion: 1, severity: 'high' }, c),
        { seenEventId },
      )

    for (const seen of [randomUUID(), await newestEventId(other)]) {
      expect(await stale(seen)).toMatchObject({
        value: {
          ok: false,
          error: {
            stale: { events: [{ kind: 'created' }, { kind: 'step_changed' }] },
          },
        },
      })
    }
  })

  it('keeps the newest events, oldest first, when more than the cap happened since (review finding)', async () => {
    const caseId = await newCase('Mange endringer')
    const seen = await newestEventId(caseId)
    await dbs.owner.query(
      `insert into case_event (school_id, case_id, kind, actor_kind, actor_member_id, body, created_at)
       select $1, $2, 'note_added', 'member', $3, jsonb_build_object('text', 'Notat ' || n),
         now() + n * interval '1 millisecond'
       from generate_series(1, 205) n`,
      [a.id, caseId, leader],
    )

    const lost = await update(
      leaderUser,
      caseId,
      (s, c) => changeStep(s, { to: 'handling', expectedVersion: 0 }, c),
      { seenEventId: seen },
    )

    if (
      !lost.ok ||
      lost.value.ok ||
      typeof lost.value.error !== 'object' ||
      lost.value.error === null ||
      !('stale' in lost.value.error)
    ) {
      throw new Error('expected a stale answer')
    }
    const texts = lost.value.error.stale.events.map(
      (e) => (e.body as { text?: string } | undefined)?.text,
    )
    expect(texts).toHaveLength(200)
    expect(texts[0]).toBe('Notat 6')
    expect(texts.at(-1)).toBe('Notat 205')
  })

  it('creates from a job with a system actor: no reporter row and no actor member (AC-16)', async () => {
    const id = randomUUID()
    const created = await withSchoolJob(dbs.app.db, { schoolId: a.id }, (tx) =>
      createCaseRecord(tx, {
        id,
        actor: { kind: 'system' },
        type: 'deviation',
        build: () =>
          createCase(
            {
              id,
              type: 'deviation',
              category: 'other',
              title: 'Fra jobb',
              activeLeaderId: leader,
            },
            { now: new Date(), actor: { kind: 'system' } },
          ),
      }),
    )
    expect(created).toMatchObject({
      ok: true,
      value: { ok: true, value: { caseId: id, replayed: false } },
    })

    const people = await dbs.owner.query(
      'select 1 from case_person where case_id = $1',
      [id],
    )
    const events = await dbs.owner.query(
      'select actor_kind, actor_member_id from case_event where case_id = $1',
      [id],
    )
    const owner = await dbs.owner.query(
      'select owner_member_id from case_file where id = $1',
      [id],
    )
    expect(people.rows).toEqual([])
    expect(events.rows).toEqual([
      { actor_kind: 'system', actor_member_id: null },
    ])
    expect(owner.rows).toEqual([{ owner_member_id: leader }])
  })

  it('stamps closed_at with the now passed in, not the database clock', async () => {
    const caseId = await newCase('Klokke')
    const now = new Date(Date.now() - 3_600_000 + 123)

    await update(leaderUser, caseId, (s) =>
      changeStep(
        s,
        { to: 'closed', expectedVersion: s.case.version, reason: 'Dobbel' },
        { now, actor: { kind: 'member', memberId: leader } },
      ),
    )

    const { rows } = await dbs.owner.query<{ closed_at: Date }>(
      'select closed_at from case_file where id = $1',
      [caseId],
    )
    expect(rows[0]?.closed_at.toISOString()).toBe(now.toISOString())
  })

  it('orders the timeline by (created_at, id), with a later created_at for each event of one write, and pages after an event id', async () => {
    const caseId = await newCase('Tidslinje')
    await update(leaderUser, caseId, (s, c) =>
      changeFields(
        s,
        {
          expectedVersion: s.case.version,
          title: 'Ny tittel',
          severity: 'high',
          dueOn: '2026-12-01',
        },
        c,
      ),
    )

    const all = await inSchool(leaderUser, a.slug, (tx) =>
      listCaseEvents(tx, { caseId }),
    )
    if (!all.ok) throw new Error('school refused')
    const events = all.value
    expect(events.map((e) => e.kind)).toEqual([
      'created',
      'title_changed',
      'severity_changed',
      'due_set',
    ])
    // JS dates keep milliseconds only, so compare the microsecond stamps in SQL.
    const stamps = await dbs.owner.query<{ kind: string; sharing: string }>(
      `select kind, count(*) over (partition by created_at) as sharing
         from case_event where case_id = $1 order by created_at`,
      [caseId],
    )
    expect(stamps.rows).toEqual(
      events.map((e) => ({ kind: e.kind, sharing: '1' })),
    )

    const page = (afterEventId: string | undefined, limit: number) =>
      inSchool(leaderUser, a.slug, async (tx) =>
        (await listCaseEvents(tx, { caseId, afterEventId, limit })).map(
          (e) => e.kind,
        ),
      )
    expect(await page(events[0]?.id, 2)).toEqual({
      ok: true,
      value: ['title_changed', 'severity_changed'],
    })
    expect(await page(events[2]?.id, 2)).toEqual({
      ok: true,
      value: ['due_set'],
    })
    expect(await page(undefined, 0)).toEqual({ ok: true, value: ['created'] })
  })

  it('throws on an event body that fails its schema, and the transaction writes nothing', async () => {
    const caseId = await newCase('Feil form')
    const bad = {
      ok: true,
      value: {
        events: [
          {
            kind: 'note_added',
            actor: { kind: 'member', memberId: leader },
            body: { text: 42 },
          },
        ],
      },
    } as unknown as Result<CaseChange, never>

    await expect(update(leaderUser, caseId, () => bad)).rejects.toThrow()
    expect(await kinds(caseId)).toEqual(['created'])
  })
})
