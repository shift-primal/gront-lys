import { randomUUID } from 'node:crypto'
import type { AccessActor, CaseView } from '@gront-lys/core/access'
import { sharedEntryIds } from '@gront-lys/core/access'
import {
  type Audience,
  addEntry,
  addNote,
  addPerson,
  type CaseChange,
  type CaseContext,
  type CaseError,
  type CaseState,
  cancel,
  changeAudience,
  changeFields,
  changeStep,
  createCase,
  redact,
  removePerson,
  saveSection,
  shareEntry,
} from '@gront-lys/core/cases'
import type { Result } from '@gront-lys/core/result'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  type CaseActionInput,
  createCaseRecord,
  listCaseEvents,
  loadAccessFacts,
  readCase,
  redactEvent,
  updateCase,
} from '../src/cases.ts'
import { accessActor, withSchool, withSchoolJob } from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  sqlState,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

// Spec 0004: who sees a case (app_case_visible) and what they may do and read in it (`can`).
describe.skipIf(!testEnv)('permission model on the app role', () => {
  let dbs: TestDbs
  let fx: Fixture
  let a: { id: string; slug: string }
  let b: { id: string; slug: string }
  const users: Record<string, string> = {}
  const members: Record<string, string> = {}

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    a = await fx.school()
    b = await fx.school()
    const roles = {
      leader: 'faglig_leder',
      deputy: 'deputy_lead',
      reporter: 'teacher',
      affected: 'teacher',
      outsider: 'teacher',
      office: 'office',
    } as const
    for (const [name, role] of Object.entries(roles)) {
      users[name] = await fx.user()
      members[name] = await fx.member({
        schoolId: a.id,
        userId: users[name],
        role,
      })
    }
    users.otherLeader = await fx.user()
    await fx.member({
      schoolId: b.id,
      userId: users.otherLeader,
      role: 'faglig_leder',
    })
    await assign('deputy', 'mc')
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function user(name: string): string {
    const id = users[name]
    if (!id) throw new Error(`no user ${name}`)
    return id
  }

  function member(name: string): string {
    const id = members[name]
    if (!id) throw new Error(`no member ${name}`)
    return id
  }

  async function assign(name: string, area: string): Promise<string> {
    const { rows } = await dbs.owner.query<{ id: string }>(
      `insert into deputy_area_assignment (school_id, area, member_id, assigned_on)
       values ($1, $2, $3, '2026-01-01') returning id`,
      [a.id, area, member(name)],
    )
    return rows[0]?.id ?? ''
  }

  function inA<T>(name: string, fn: Parameters<typeof withSchool<T>>[2]) {
    return withSchool(dbs.app.db, { userId: user(name), slug: a.slug }, fn)
  }

  // The error of a nested result, or 'ok'.
  function answer(
    r: Result<Result<unknown, unknown>, unknown>,
  ): string | object {
    if (!r.ok) return String(r.error)
    if (r.value.ok) return 'ok'
    const e = r.value.error
    return typeof e === 'string' ? e : 'stale'
  }

  function ctx(memberId: string): CaseContext {
    return { now: new Date(), actor: { kind: 'member', memberId } }
  }

  async function create(
    name: string,
    input: {
      title?: string
      classCode?: string
      audience?: Audience
      ownerMemberId?: string
    } = {},
  ) {
    const id = randomUUID()
    const r = await inA(name, (tx, scope) =>
      createCaseRecord(tx, {
        id,
        type: 'deviation',
        actor: accessActor(scope),
        build: () =>
          createCase(
            {
              id,
              type: 'deviation',
              category: 'other',
              title: input.title ?? 'Sak',
              classCode: input.classCode,
              audience: input.audience,
              ownerMemberId: input.ownerMemberId,
              owner: input.ownerMemberId ? { status: 'active' } : undefined,
              reporterMemberId: scope.memberId,
              activeLeaderId: member('leader'),
            },
            ctx(scope.memberId),
          ),
      }),
    )
    return { id, r }
  }

  async function newCase(
    name: string,
    input: Parameters<typeof create>[1] = {},
  ): Promise<string> {
    const { id, r } = await create(name, input)
    if (answer(r) !== 'ok') throw new Error(`create refused: ${answer(r)}`)
    return id
  }

  async function newestEventId(caseId: string): Promise<string> {
    const { rows } = await dbs.owner.query<{ id: string }>(
      'select id from case_event where case_id = $1 order by created_at desc, id desc limit 1',
      [caseId],
    )
    return rows[0]?.id ?? ''
  }

  async function act(
    name: string,
    caseId: string,
    action: CaseActionInput,
    fn: (state: CaseState, c: CaseContext) => Result<CaseChange, CaseError>,
    seenEventId?: string,
  ) {
    const seen = seenEventId ?? (await newestEventId(caseId))
    return inA(name, (tx, scope) =>
      updateCase(tx, {
        caseId,
        seenEventId: seen,
        actor: accessActor(scope),
        action,
        act: (state) => fn(state, ctx(scope.memberId)),
      }),
    )
  }

  async function view(name: string, caseId: string): Promise<CaseView> {
    const r = await inA(name, (tx, scope) =>
      readCase(tx, { caseId, actor: accessActor(scope) }),
    )
    if (!r.ok || !r.value.ok) throw new Error(`cannot read ${caseId}`)
    return r.value.value
  }

  async function readAnswer(name: string, caseId: string) {
    return answer(
      await inA(name, (tx, scope) =>
        readCase(tx, { caseId, actor: accessActor(scope) }),
      ),
    )
  }

  const add = (memberId: string, role: 'affected' | 'reporter') =>
    ((s, c) =>
      addPerson(
        s,
        { memberId, role, member: { status: 'active' } },
        c,
      )) satisfies Parameters<typeof act>[3]

  it('shows the affected teacher the spine, the shared fact and themselves, and never the reporter (AC-3, AC-10, AC-12, AC-13)', async () => {
    const caseId = await newCase('reporter', { classCode: 'B' })
    await act(
      'reporter',
      caseId,
      { key: 'saveSection', section: 'description' },
      (s, c) =>
        saveSection(
          s,
          { key: 'description', content: { text: 'Hva skjedde' } },
          c,
        ),
    )
    await act(
      'leader',
      caseId,
      { key: 'addPerson' },
      add(member('affected'), 'affected'),
    )
    const sharedId = randomUUID()
    expect(
      answer(
        await act(
          'leader',
          caseId,
          { key: 'addEntry', section: 'facts' },
          (s, c) =>
            addEntry(
              s,
              {
                id: sharedId,
                key: 'facts',
                content: { text: 'Delt' },
                share: true,
              },
              c,
            ),
        ),
      ),
    ).toBe('ok')
    await act('leader', caseId, { key: 'addEntry', section: 'facts' }, (s, c) =>
      addEntry(
        s,
        { id: randomUUID(), key: 'facts', content: { text: 'Intern' } },
        c,
      ),
    )
    await act('leader', caseId, { key: 'addNote' }, (s, c) =>
      addNote(s, { id: randomUUID(), text: 'Notat' }, c),
    )

    const affected = await view('affected', caseId)
    expect(affected.events.map((e) => e.kind)).toEqual([
      'created',
      'person_added',
      'entry_added',
    ])
    expect(affected.events[0]?.actor).toEqual({ kind: 'masked' })
    expect(affected.events[2]?.id).toBe(sharedId)
    expect(affected.people).toEqual([
      { memberId: member('affected'), role: 'affected' },
    ])
    expect(affected.sections).toEqual([])
    expect(affected.allowed).toEqual({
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

    const reporter = await view('reporter', caseId)
    expect(reporter.sections.map((s) => s.key)).toEqual(['description'])
    expect(reporter.events.some((e) => e.kind === 'entry_added')).toBe(false)
    expect(reporter.events.some((e) => e.kind === 'note_added')).toBe(false)

    const leader = await view('leader', caseId)
    expect(leader.events.map((e) => e.kind)).toContain('entry_shared')
    expect(leader.people).toHaveLength(2)

    // The MC deputy has no part in a class B case.
    expect(await readAnswer('deputy', caseId)).toBe('not_found')
  })

  it('answers a hidden case exactly like one that never existed, and leaks it through no query (AC-3, AC-5)', async () => {
    const caseId = await newCase('reporter', { title: 'Skjult' })
    const missing = randomUUID()
    for (const id of [caseId, missing]) {
      expect(await readAnswer('outsider', id)).toBe('not_found')
      expect(
        answer(
          await act('outsider', id, { key: 'changeStep' }, (s, c) =>
            changeStep(s, { to: 'handling', expectedVersion: 1 }, c),
          ),
        ),
      ).toBe('not_found')
    }
    const eventId = await newestEventId(caseId)
    expect(
      answer(
        await inA('outsider', (tx, scope) =>
          redactEvent(tx, {
            caseId,
            eventId,
            actor: accessActor(scope),
            act: (e) => redact(e, { reason: 'x' }, ctx(scope.memberId)),
          }),
        ),
      ),
    ).toBe('not_found')

    const raw = await inA('outsider', async (tx) => {
      const count = (q: ReturnType<typeof sql>) =>
        tx.execute<{ n: number }>(q).then((r) => Number(r.rows[0]?.n))
      return {
        byId: await count(
          sql`select count(*) as n from case_file where id = ${caseId}`,
        ),
        events: await count(
          sql`select count(*) as n from case_event where case_id = ${caseId}`,
        ),
        people: await count(
          sql`select count(*) as n from case_person where case_id = ${caseId}`,
        ),
        updated: (
          await tx.execute(
            sql`update case_file set title = 'Tatt' where id = ${caseId}`,
          )
        ).rowCount,
        listed: await count(
          sql`select count(*) as n from case_file where title = 'Skjult'`,
        ),
      }
    })
    expect(raw).toEqual({
      ok: true,
      value: { byId: 0, events: 0, people: 0, updated: 0, listed: 0 },
    })
    const { rows } = await dbs.owner.query(
      'select title from case_file where id = $1',
      [caseId],
    )
    expect(rows).toEqual([{ title: 'Skjult' }])
  })

  it('fails closed without a member, and shows a school job every case of its school only (AC-4)', async () => {
    const caseId = await newCase('reporter', { audience: 'restricted' })
    const tables = ['case_file', 'case_event', 'case_person', 'case_section']
    const counts = await dbs.app.db.transaction(async (tx) => {
      await tx.execute(sql`select set_config('app.school_id', ${a.id}, true)`)
      return Promise.all(
        tables.map((t) =>
          tx
            .execute<{ n: number }>(sql.raw(`select count(*) as n from ${t}`))
            .then((r) => Number(r.rows[0]?.n)),
        ),
      )
    })
    expect(counts).toEqual([0, 0, 0, 0])

    const system: AccessActor = { kind: 'system' }
    const job = await withSchoolJob(dbs.app.db, { schoolId: a.id }, (tx) =>
      readCase(tx, { caseId, actor: system }),
    )
    expect(answer(job)).toBe('ok')
    const other = await withSchoolJob(dbs.app.db, { schoolId: b.id }, (tx) =>
      readCase(tx, { caseId, actor: system }),
    )
    expect(answer(other)).toBe('not_found')
  })

  it('gives the MC deputy leader rights in MC cases, and nothing once the area ends (AC-3, AC-6, AC-7)', async () => {
    const standard = await newCase('reporter', { classCode: 'A' })
    const restricted = await newCase('reporter', {
      classCode: 'A',
      audience: 'restricted',
    })
    const classB = await newCase('reporter', { classCode: 'B' })

    expect(await readAnswer('deputy', standard)).toBe('ok')
    expect(await readAnswer('deputy', restricted)).toBe('not_found')
    expect(await readAnswer('deputy', classB)).toBe('not_found')

    // On a restricted case the deputy only sees it once on it, and then without leader rights.
    await act(
      'leader',
      restricted,
      { key: 'addPerson' },
      add(member('deputy'), 'affected'),
    )
    expect(await readAnswer('deputy', restricted)).toBe('ok')
    expect(
      answer(
        await act('deputy', restricted, { key: 'cancel' }, (s, c) =>
          cancel(s, { expectedVersion: s.case.version, reason: 'Nei' }, c),
        ),
      ),
    ).toBe('forbidden')

    const move = (to: string) =>
      act(
        'deputy',
        standard,
        { key: 'changeFields', fields: ['class'], toClassCode: to },
        (s, c) =>
          changeFields(
            s,
            { expectedVersion: s.case.version, classCode: to },
            c,
          ),
      )
    expect(answer(await move('A1'))).toBe('ok')
    expect(answer(await move('B'))).toBe('forbidden')
    expect(
      answer(
        await act('deputy', standard, { key: 'cancel' }, (s, c) =>
          cancel(s, { expectedVersion: s.case.version, reason: 'Feil' }, c),
        ),
      ),
    ).toBe('ok')
    expect((await view('deputy', standard)).area).toBe('mc')

    await dbs.owner.query(
      "update deputy_area_assignment set ended_on = '2026-09-30' where member_id = $1",
      [member('deputy')],
    )
    const scope = await inA('deputy', async (_tx, s) => s.deputyAreas)
    expect(scope).toEqual({ ok: true, value: [] })
    expect(await readAnswer('deputy', standard)).toBe('not_found')
    await assign('deputy', 'mc')
  })

  it('lets a teacher who owns a case work it, not reshape it (AC-7)', async () => {
    const caseId = await newCase('leader', {
      ownerMemberId: member('outsider'),
    })
    expect(
      answer(
        await act('outsider', caseId, { key: 'changeStep' }, (s, c) =>
          changeStep(s, { to: 'handling', expectedVersion: s.case.version }, c),
        ),
      ),
    ).toBe('ok')
    expect(
      answer(
        await act(
          'outsider',
          caseId,
          { key: 'changeFields', fields: ['due'] },
          (s, c) =>
            changeFields(
              s,
              { expectedVersion: s.case.version, dueOn: '2026-10-10' },
              c,
            ),
        ),
      ),
    ).toBe('ok')
    expect(
      answer(
        await act(
          'outsider',
          caseId,
          { key: 'changeFields', fields: ['severity'] },
          (s, c) =>
            changeFields(
              s,
              { expectedVersion: s.case.version, severity: 'high' },
              c,
            ),
        ),
      ),
    ).toBe('forbidden')
    expect(
      answer(
        await act('outsider', caseId, { key: 'cancel' }, (s, c) =>
          cancel(s, { expectedVersion: s.case.version, reason: 'Nei' }, c),
        ),
      ),
    ).toBe('forbidden')
    // A declared action cannot carry more than it says.
    expect(
      answer(
        await act(
          'outsider',
          caseId,
          { key: 'changeFields', fields: ['due'] },
          (s, c) =>
            changeFields(
              s,
              { expectedVersion: s.case.version, severity: 'low' },
              c,
            ),
        ),
      ),
    ).toBe('forbidden')
    // The owner writes facts, but only a leader may share one.
    expect(
      answer(
        await act(
          'outsider',
          caseId,
          { key: 'addEntry', section: 'facts' },
          (s, c) =>
            addEntry(
              s,
              {
                id: randomUUID(),
                key: 'facts',
                content: { text: 'x' },
                share: true,
              },
              c,
            ),
        ),
      ),
    ).toBe('forbidden')
  })

  it('checks who creates and who picks a wider audience, before taking a number (AC-8)', async () => {
    expect(answer((await create('office')).r)).toBe('ok')
    expect(
      answer((await create('reporter', { audience: 'restricted' })).r),
    ).toBe('ok')
    const before = await dbs.owner.query<{ n: number }>(
      "select last_number as n from case_counter where school_id = $1 and type = 'deviation'",
      [a.id],
    )
    expect(answer((await create('reporter', { audience: 'team' })).r)).toBe(
      'forbidden',
    )
    const { id } = await create('leader', { audience: 'team' })
    const { rows } = await dbs.owner.query(
      "select c.number, e.body ->> 'audience' as audience from case_file c join case_event e on e.case_id = c.id and e.kind = 'created' where c.id = $1",
      [id],
    )
    expect(rows).toEqual([
      { number: Number(before.rows[0]?.n) + 1, audience: 'team' },
    ])
  })

  it('changes the audience by the rules, on a closed case too (AC-9)', async () => {
    const caseId = await newCase('reporter', { classCode: 'A' })
    const to = (name: string, audience: Audience, version?: number) =>
      act(
        name,
        caseId,
        { key: 'changeAudience', toAudience: audience },
        (s, c) =>
          changeAudience(
            s,
            { expectedVersion: version ?? s.case.version, audience },
            c,
          ),
      )
    expect(answer(await to('deputy', 'team'))).toBe('ok')
    expect(answer(await to('deputy', 'standard'))).toBe('forbidden')
    expect(answer(await to('reporter', 'restricted'))).toBe('forbidden')

    await act('leader', caseId, { key: 'changeStep' }, (s, c) =>
      changeStep(
        s,
        { to: 'closed', expectedVersion: s.case.version, reason: 'Dobbel' },
        c,
      ),
    )
    const version = (await view('leader', caseId)).case.version
    expect(answer(await to('leader', 'restricted', version))).toBe('ok')
    expect(answer(await to('leader', 'team', version))).toBe('stale')
    const { rows } = await dbs.owner.query(
      "select body from case_event where case_id = $1 and kind = 'audience_changed' order by created_at",
      [caseId],
    )
    expect(rows.map((r) => r.body)).toEqual([
      { from: 'standard', to: 'team' },
      { from: 'team', to: 'restricted' },
    ])
    // Restricted and not on it: the deputy lost sight of it.
    expect(await readAnswer('deputy', caseId)).toBe('not_found')
  })

  it('lets only writers write sections and only notes readers add notes (AC-10, AC-11)', async () => {
    const caseId = await newCase('reporter')
    await act(
      'leader',
      caseId,
      { key: 'addPerson' },
      add(member('affected'), 'affected'),
    )
    expect(
      answer(
        await act(
          'affected',
          caseId,
          { key: 'saveSection', section: 'description' },
          (s, c) =>
            saveSection(
              s,
              { key: 'description', content: { text: 'Mitt' } },
              c,
            ),
        ),
      ),
    ).toBe('forbidden')
    expect(
      answer(
        await act('reporter', caseId, { key: 'addNote' }, (s, c) =>
          addNote(s, { id: randomUUID(), text: 'Hei' }, c),
        ),
      ),
    ).toBe('forbidden')
  })

  it('shares and unshares an entry, latest wins, and refuses anything that is not an entry (AC-12)', async () => {
    const caseId = await newCase('reporter')
    await act(
      'leader',
      caseId,
      { key: 'addPerson' },
      add(member('affected'), 'affected'),
    )
    const entryId = randomUUID()
    await act('leader', caseId, { key: 'addEntry', section: 'facts' }, (s, c) =>
      addEntry(s, { id: entryId, key: 'facts', content: { text: 'Fakta' } }, c),
    )
    await act(
      'reporter',
      caseId,
      { key: 'saveSection', section: 'description' },
      (s, c) =>
        saveSection(s, { key: 'description', content: { text: 'Tekst' } }, c),
    )
    const share = (targetId: string, shared: boolean) =>
      inA('leader', async (tx, scope) => {
        const events = await listCaseEvents(tx, { caseId })
        const facts = await loadAccessFacts(tx, { caseId })
        return updateCase(tx, {
          caseId,
          seenEventId: events.at(-1)?.id ?? '',
          actor: accessActor(scope),
          action: { key: 'shareEntry', section: 'facts' },
          act: (s) =>
            shareEntry(
              s,
              {
                key: 'facts',
                entry: events.find((e) => e.id === targetId),
                shared,
                isShared: sharedEntryIds(facts.shareEvents).has(targetId),
              },
              ctx(scope.memberId),
            ),
        })
      })
    const seesEntry = async () =>
      (await view('affected', caseId)).events.some((e) => e.id === entryId)

    expect(answer(await share(entryId, true))).toBe('ok')
    expect(await seesEntry()).toBe(true)
    expect(answer(await share(entryId, false))).toBe('ok')
    expect(await seesEntry()).toBe(false)
    expect(answer(await share(entryId, true))).toBe('ok')
    expect(await seesEntry()).toBe(true)

    const description = await newestEventId(caseId)
    expect(answer(await share(description, true))).toBe('invalid_share')
    expect(
      (await view('affected', caseId)).events.some(
        (e) => e.kind === 'entry_shared',
      ),
    ).toBe(false)
  })

  it('never leaks through a stale answer (AC-14)', async () => {
    const caseId = await newCase('reporter')
    const seen = await newestEventId(caseId)
    await act(
      'reporter',
      caseId,
      { key: 'saveSection', section: 'description' },
      (s, c) =>
        saveSection(s, { key: 'description', content: { text: 'En' } }, c),
    )
    await act('leader', caseId, { key: 'addNote' }, (s, c) =>
      addNote(s, { id: randomUUID(), text: 'Hemmelig' }, c),
    )
    await act('leader', caseId, { key: 'addEntry', section: 'facts' }, (s, c) =>
      addEntry(
        s,
        { id: randomUUID(), key: 'facts', content: { text: 'Intern' } },
        c,
      ),
    )
    // A second first save: the form never saw the first one.
    const lost = await act(
      'reporter',
      caseId,
      { key: 'saveSection', section: 'description' },
      (s, c) =>
        saveSection(s, { key: 'description', content: { text: 'To' } }, c),
      seen,
    )
    expect(answer(lost)).toBe('stale')
    if (!lost.ok || lost.value.ok || typeof lost.value.error !== 'object') {
      throw new Error('expected a stale answer')
    }
    const { stale } = lost.value.error as { stale: { current: CaseView } }
    expect(stale.current.events.map((e) => e.kind)).toEqual(['section_saved'])
    expect(stale.current.people).toEqual([
      { memberId: member('reporter'), role: 'reporter' },
    ])
  })

  it('lets the faglig leder of a closed school read, and offers no write (AC-5, AC-15)', async () => {
    const closed = await fx.school('closed')
    const userId = await fx.user()
    const leaderId = await fx.member({
      schoolId: closed.id,
      userId,
      role: 'faglig_leder',
    })
    const { rows } = await dbs.owner.query<{ id: string }>(
      `insert into case_file (school_id, type, number, title, stage, step, owner_member_id, audience)
       values ($1, 'deviation', 1, 'Arkiv', 'new', 'reported', $2, 'standard') returning id`,
      [closed.id, leaderId],
    )
    const caseId = rows[0]?.id ?? ''
    const r = await withSchool(
      dbs.app.db,
      { userId, slug: closed.slug },
      (tx, scope) => readCase(tx, { caseId, actor: accessActor(scope) }),
    )
    expect(r.ok && r.value.ok && r.value.value.allowed).toEqual({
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
    // Every write answers read_only before any query that would lock (review finding).
    const eventId = await newestEventId(caseId)
    const closedAs = <T>(fn: Parameters<typeof withSchool<T>>[2]) =>
      withSchool(dbs.app.db, { userId, slug: closed.slug }, fn)
    const writes = await closedAs(async (tx, scope) => ({
      update: await updateCase(tx, {
        caseId,
        seenEventId: eventId,
        actor: accessActor(scope),
        action: { key: 'changeStep' },
        act: (s) =>
          changeStep(
            s,
            { to: 'handling', expectedVersion: s.case.version },
            ctx(scope.memberId),
          ),
      }),
      redact: await redactEvent(tx, {
        caseId,
        eventId,
        actor: accessActor(scope),
        act: (e) => redact(e, { reason: 'x' }, ctx(scope.memberId)),
      }),
    }))
    expect(writes).toEqual({
      ok: true,
      value: {
        update: { ok: false, error: 'read_only' },
        redact: { ok: false, error: 'read_only' },
      },
    })
  })

  it('keeps one current holder per area, and assignments as history (AC-16)', async () => {
    const state = await sqlState(assign('reporter', 'mc'))
    expect(state).toBe('23505')
    const deleted = await inA('leader', (tx) =>
      sqlState(tx.execute(sql`delete from deputy_area_assignment`)),
    )
    expect(deleted).toEqual({ ok: true, value: '42501' })
  })
  // The same context `withSchool` sets, by hand, so a member it would refuse can be asked too.
  async function visibleAs(
    userId: string | undefined,
    ids: readonly string[],
    system = false,
  ): Promise<string[]> {
    return dbs.app.db.transaction(async (tx) => {
      await tx.execute(
        sql`select set_config('app.user_id', ${userId ?? ''}, true), set_config('app.school_id', ${a.id}, true), set_config('app.actor', ${system ? 'system' : ''}, true)`,
      )
      const { rows } = await tx.execute<{ id: string }>(
        sql`select id from case_file where id = any(${sql.raw(`array[${ids.map((id) => `'${id}'::uuid`).join(', ')}]`)}) order by number`,
      )
      return rows.map((r) => r.id)
    })
  }

  it('shows each role exactly the cases the audience table gives it (AC-3, AC-4, AC-6)', async () => {
    const restrictedA = await newCase('leader', {
      classCode: 'A',
      audience: 'restricted',
    })
    const standardA = await newCase('leader', { classCode: 'A' })
    const teamB = await newCase('leader', { classCode: 'B', audience: 'team' })
    const ownedB = await newCase('leader', {
      classCode: 'B',
      ownerMemberId: member('outsider'),
    })
    const noClass = await newCase('leader')
    await act(
      'leader',
      noClass,
      { key: 'addPerson' },
      add(member('affected'), 'affected'),
    )
    const all = [restrictedA, standardA, teamB, ownedB, noClass]
    const gone = await fx.user()
    await fx.member({
      schoolId: a.id,
      userId: gone,
      role: 'faglig_leder',
      status: 'deactivated',
    })

    expect(await visibleAs(user('leader'), all)).toEqual(all)
    expect(await visibleAs(user('deputy'), all)).toEqual([standardA, teamB])
    expect(await visibleAs(user('affected'), all)).toEqual([teamB, noClass])
    expect(await visibleAs(user('outsider'), all)).toEqual([teamB, ownedB])
    expect(await visibleAs(user('office'), all)).toEqual([])
    expect(await visibleAs(gone, all)).toEqual([])
    expect(await visibleAs(undefined, all)).toEqual([])
    expect(await visibleAs(undefined, all, true)).toEqual(all)
    expect(
      await inA('deputy', async (_tx, scope) => scope.deputyAreas),
    ).toEqual({
      ok: true,
      value: ['mc'],
    })
  })

  it('refuses in the database a raw update by the deputy that would hide a case from them (AC-7, AC-9)', async () => {
    const caseId = await newCase('reporter', { classCode: 'A' })
    const raw = (set: ReturnType<typeof sql>) =>
      inA('deputy', (tx) =>
        sqlState(
          tx.execute(sql`update case_file set ${set} where id = ${caseId}`),
        ),
      )
    expect(await raw(sql`class_code = 'B'`)).toEqual({
      ok: true,
      value: '42501',
    })
    expect(await raw(sql`audience = 'restricted'`)).toEqual({
      ok: true,
      value: '42501',
    })
    const moved = await inA('deputy', (tx) =>
      tx.execute(
        sql`update case_file set class_code = 'A1' where id = ${caseId}`,
      ),
    )
    expect(moved.ok && moved.value.rowCount).toBe(1)
  })

  it('keeps someone removed from the case masked (AC-13)', async () => {
    const caseId = await newCase('reporter')
    await act(
      'leader',
      caseId,
      { key: 'addPerson' },
      add(member('affected'), 'affected'),
    )
    await act(
      'leader',
      caseId,
      { key: 'addPerson' },
      add(member('outsider'), 'affected'),
    )
    await act('leader', caseId, { key: 'removePerson' }, (s, c) =>
      removePerson(s, { memberId: member('outsider'), role: 'affected' }, c),
    )
    const facts = await inA('leader', (tx) => loadAccessFacts(tx, { caseId }))
    expect(facts.ok && [...facts.value.everPersonIds].sort()).toEqual(
      [member('reporter'), member('affected'), member('outsider')].sort(),
    )
    const affected = await view('affected', caseId)
    expect(affected.events.map((e) => e.kind)).toEqual([
      'created',
      'person_added',
    ])
    expect(affected.events[0]?.actor).toEqual({ kind: 'masked' })
  })

  it('writes nothing for a change to the same audience (AC-9)', async () => {
    const caseId = await newCase('reporter')
    const same = await act(
      'leader',
      caseId,
      { key: 'changeAudience', toAudience: 'standard' },
      (s, c) =>
        changeAudience(
          s,
          { expectedVersion: s.case.version, audience: 'standard' },
          c,
        ),
    )
    expect(answer(same)).toBe('ok')
    const { rows } = await dbs.owner.query(
      'select version, (select count(*)::int from case_event where case_id = $1) as events from case_file where id = $1',
      [caseId],
    )
    expect(rows).toEqual([{ version: 1, events: 1 }])
  })
  it('pages the timeline by readable events, so hidden ones never cut a page short', async () => {
    const caseId = await newCase('reporter')
    await act(
      'leader',
      caseId,
      { key: 'addPerson' },
      add(member('affected'), 'affected'),
    )
    for (const text of ['En', 'To', 'Tre']) {
      await act('leader', caseId, { key: 'addNote' }, (s, c) =>
        addNote(s, { id: randomUUID(), text }, c),
      )
    }
    const shared = randomUUID()
    await act('leader', caseId, { key: 'addEntry', section: 'facts' }, (s, c) =>
      addEntry(
        s,
        { id: shared, key: 'facts', content: { text: 'Delt' }, share: true },
        c,
      ),
    )
    const page = (afterEventId?: string) =>
      inA('affected', (tx, scope) =>
        readCase(tx, {
          caseId,
          actor: accessActor(scope),
          afterEventId,
          limit: 2,
        }),
      ).then((r) => {
        if (!r.ok || !r.value.ok) throw new Error('cannot read')
        return r.value.value
      })
    const first = await page()
    expect(first.events.map((e) => e.kind)).toEqual(['created', 'person_added'])
    expect(first.nextAfterEventId).toBe(first.events[1]?.id)
    const second = await page(first.nextAfterEventId)
    expect(second.events.map((e) => e.id)).toEqual([shared])
    expect(second.nextAfterEventId).toBeUndefined()
  })

  it('checks the class a change really moves to, not the one declared (review finding)', async () => {
    const caseId = await newCase('reporter', { classCode: 'A' })
    const lied = await act(
      'deputy',
      caseId,
      { key: 'changeFields', fields: ['class'], toClassCode: 'A1' },
      (s, c) =>
        changeFields(s, { expectedVersion: s.case.version, classCode: 'B' }, c),
    )
    expect(answer(lied)).toBe('forbidden')
    expect((await view('leader', caseId)).case.classCode).toBe('A')
  })

  it('answers a class code that is no class with invalid_class, before taking a number or writing (review finding)', async () => {
    const counter = () =>
      dbs.owner
        .query<{ n: number }>(
          "select last_number as n from case_counter where school_id = $1 and type = 'deviation'",
          [a.id],
        )
        .then((r) => r.rows[0]?.n)
    const before = await counter()
    const { id, r } = await create('leader', { classCode: 'ZZ' })
    expect(answer(r)).toBe('invalid_class')
    expect(await counter()).toBe(before)
    const { rowCount } = await dbs.owner.query(
      'select 1 from case_file where id = $1',
      [id],
    )
    expect(rowCount).toBe(0)

    const caseId = await newCase('leader', { classCode: 'A' })
    const moveTo = (declared: string, really: string) =>
      act(
        'leader',
        caseId,
        { key: 'changeFields', fields: ['class'], toClassCode: declared },
        (s, c) =>
          changeFields(
            s,
            { expectedVersion: s.case.version, classCode: really },
            c,
          ),
      )
    expect(answer(await moveTo('ZZ', 'ZZ'))).toBe('invalid_class')
    expect(answer(await moveTo('B', 'ZZ'))).toBe('invalid_class')
    expect((await view('leader', caseId)).case.classCode).toBe('A')
  })

  it('lets only a leader name an owner at create, and needs a member to be its reporter (review findings)', async () => {
    expect(
      answer(
        (await create('reporter', { ownerMemberId: member('reporter') })).r,
      ),
    ).toBe('forbidden')
    expect(
      answer(
        (
          await create('deputy', {
            classCode: 'A',
            ownerMemberId: member('deputy'),
          })
        ).r,
      ),
    ).toBe('ok')
    const id = randomUUID()
    await expect(
      inA('office', (tx, scope) =>
        createCaseRecord(tx, {
          id,
          type: 'deviation',
          actor: accessActor(scope),
          build: () =>
            createCase(
              {
                id,
                type: 'deviation',
                category: 'other',
                title: 'Uten melder',
                activeLeaderId: member('leader'),
              },
              ctx(scope.memberId),
            ),
        }),
      ),
    ).rejects.toThrow('a member creates a case as its reporter')
  })

  it('refuses a change built for another actor than the one checked (review finding)', async () => {
    const caseId = await newCase('reporter')
    await expect(
      inA('leader', (tx, scope) =>
        updateCase(tx, {
          caseId,
          seenEventId: '',
          actor: accessActor(scope),
          action: { key: 'changeStep' },
          act: (s) =>
            changeStep(
              s,
              { to: 'handling', expectedVersion: s.case.version },
              ctx(member('reporter')),
            ),
        }),
      ),
    ).rejects.toThrow('the change was built for another actor')
  })
})
