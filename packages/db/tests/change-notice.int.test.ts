import { osloDay } from '@gront-lys/core/oslo'
import { sql } from 'drizzle-orm'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import { pruneAuditLog } from '../src/audit.ts'
import {
  addChangeEntry,
  type ChangeNoticeRead,
  dismissChangeLine,
  markChangeNoticeSent,
  readChangeNoticeFacts,
  readChangeNoticeHistory,
  readSentChangeNotice,
  removeChangeEntry,
  startChangeNotice,
} from '../src/change-notice.ts'
import { saveSchoolIdentity } from '../src/school-info.ts'
import { type Tx, withSchool } from '../src/tenancy.ts'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  sqlState,
  type TestDbs,
  testEnv,
} from './support/test-db.ts'

// Spec 0038: the change notice's reads and writes on the app role, the guards on every role, and
// retention keeping each school's newest letter (AC-2, AC-8 to AC-11, AC-15, AC-17).
describe.skipIf(!testEnv)('change notice (spec 0038)', () => {
  let dbs: TestDbs
  let fx: Fixture
  let s: { id: string; slug: string }
  let leaderAccount: string
  let leader: string
  let teacherAccount: string
  const base = Date.now()
  // Each step a minute after the last, so the logs order after the rows they follow.
  let step = 0
  const tick = () => new Date(base + ++step * 60_000)

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    s = await fx.school()
    leaderAccount = await fx.user()
    leader = await fx.member({
      schoolId: s.id,
      userId: leaderAccount,
      role: 'faglig_leder',
    })
    teacherAccount = await fx.user()
    await fx.member({ schoolId: s.id, userId: teacherAccount })
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function as<T>(account: string, fn: (tx: Tx) => Promise<T>) {
    return withSchool(dbs.app.db, { userId: account, slug: s.slug }, fn)
  }

  async function asLeader<T>(fn: (tx: Tx) => Promise<T>): Promise<T> {
    const result = await as(leaderAccount, fn)
    if (!result.ok) throw new Error(result.error)
    return result.value
  }

  async function stateAs(account: string, statement: ReturnType<typeof sql>) {
    try {
      await as(account, (tx) => tx.execute(statement))
      return 'ok'
    } catch (error) {
      return sqlState(Promise.reject(error))
    }
  }

  const actor = (now: Date) => ({ schoolId: s.id, actorMemberId: leader, now })

  function read(now: Date): Promise<ChangeNoticeRead> {
    return asLeader((tx) =>
      readChangeNoticeFacts(tx, { schoolId: s.id, today: osloDay(now) }),
    )
  }

  async function started(now: Date) {
    const r = await read(now)
    if (!r.started) throw new Error('not started')
    return r
  }

  async function events() {
    const { rows } = await dbs.owner.query<{ kind: string }>(
      `select kind from school_event where school_id = $1 and kind like 'change_%'
        order by created_at`,
      [s.id],
    )
    return rows.map((r) => r.kind)
  }

  it('shows nothing before the starting point, and refuses everyone but the leader', async () => {
    const now = tick()
    expect((await read(now)).started).toBe(false)
    expect(
      await asLeader((tx) =>
        addChangeEntry(tx, {
          ...actor(now),
          topic: 'other',
          happenedOn: osloDay(now),
          text: 'Noe',
        }),
      ),
    ).toEqual({ ok: false, error: 'not_started' })
    const insert = sql`insert into change_notice (school_id, actor_member_id, kind, state, lines)
      values (${s.id}, ${leader}, 'baseline', '{}', '{}')`
    expect(await stateAs(teacherAccount, insert)).toBe('42501')
  })

  it('takes the starting point once (AC-2)', async () => {
    const now = tick()
    expect(await asLeader((tx) => startChangeNotice(tx, actor(now)))).toEqual({
      ok: true,
      value: undefined,
    })
    expect(
      await asLeader((tx) => startChangeNotice(tx, actor(tick()))),
    ).toEqual({ ok: false, error: 'stale' })
    const r = await started(tick())
    expect(r.pending).toEqual([])
    expect(r.last.state.orgNumber).toBe('910000004')
    expect(r.last.state.staff).toContain(leader)
    expect(await events()).toEqual(['change_notice_started'])
  })

  it('lists a change, dismisses it with a reason and restores it (AC-5, AC-8)', async () => {
    const { rows } = await dbs.owner.query<{ version: number }>(
      'select version from school where id = $1',
      [s.id],
    )
    const now = tick()
    const saved = await asLeader((tx) =>
      saveSchoolIdentity(tx, {
        ...actor(now),
        version: rows[0]?.version ?? 0,
        displayName: 'Nord Trafikkskole',
        legalName: undefined,
        orgNumber: '974760673',
        approvalReference: undefined,
      }),
    )
    expect(saved.ok).toBe(true)
    const r = await started(tick())
    expect(r.pending).toEqual([
      expect.objectContaining({
        kind: 'org_number_changed',
        from: '910000004',
        to: '974760673',
        date: osloDay(now),
      }),
    ])
    const key = r.pending[0]?.key ?? ''

    expect(
      await asLeader((tx) =>
        dismissChangeLine(tx, {
          ...actor(tick()),
          lineKey: 'not-a-line',
          reason: 'Feil',
        }),
      ),
    ).toEqual({ ok: false, error: 'stale' })
    await asLeader((tx) =>
      dismissChangeLine(tx, { ...actor(tick()), lineKey: key, reason: 'Feil' }),
    )
    const dismissed = await started(tick())
    expect(dismissed.pending).toEqual([])
    expect(dismissed.dismissed).toHaveLength(1)
    expect(dismissed.linesKey).not.toBe(r.linesKey)

    const entryId = dismissed.entries[0]?.id ?? ''
    await asLeader((tx) => removeChangeEntry(tx, { ...actor(tick()), entryId }))
    expect(
      await asLeader((tx) =>
        removeChangeEntry(tx, { ...actor(tick()), entryId }),
      ),
    ).toEqual({ ok: false, error: 'stale' })
    expect((await started(tick())).pending).toHaveLength(1)
  })

  it('marks the letter sent only for the lines the page showed, and attaches its entries (AC-9, AC-10)', async () => {
    const now = tick()
    await asLeader((tx) =>
      addChangeEntry(tx, {
        ...actor(now),
        topic: 'opening_hours_changed',
        happenedOn: osloDay(now),
        text: 'Nye åpningstider fra mandag',
      }),
    )
    const shown = await started(tick())
    expect(shown.pending.map((l) => l.kind).sort()).toEqual([
      'manual',
      'org_number_changed',
    ])
    expect(
      await asLeader((tx) =>
        markChangeNoticeSent(tx, { ...actor(tick()), linesKey: 'gammel' }),
      ),
    ).toEqual({ ok: false, error: 'stale' })
    const sentAt = tick()
    expect(
      await asLeader((tx) =>
        markChangeNoticeSent(tx, {
          ...actor(sentAt),
          linesKey: shown.linesKey,
        }),
      ),
    ).toEqual({ ok: true, value: undefined })

    const after = await started(tick())
    expect(after.pending).toEqual([])
    expect(after.entries).toEqual([])
    expect(after.last.state.orgNumber).toBe('974760673')
    expect(
      await asLeader((tx) =>
        markChangeNoticeSent(tx, {
          ...actor(tick()),
          linesKey: after.linesKey,
        }),
      ),
    ).toEqual({ ok: false, error: 'nothing_to_send' })

    // AC-11: the history, newest first, and the stored letter.
    const history = await asLeader((tx) => readChangeNoticeHistory(tx))
    expect(history.map((h) => [h.kind, h.lineCount])).toEqual([
      ['sent', 2],
      ['baseline', 0],
    ])
    const letter = await asLeader((tx) =>
      readSentChangeNotice(tx, history[0]?.id ?? ''),
    )
    expect(letter?.lines.map((l) => l.kind).sort()).toEqual([
      'manual',
      'org_number_changed',
    ])
    expect(
      await asLeader((tx) => readSentChangeNotice(tx, history[1]?.id ?? '')),
    ).toBeUndefined()
    expect(await events()).toEqual([
      'change_notice_started',
      'change_line_dismissed',
      'change_line_restored',
      'change_entry_added',
      'change_notice_sent',
    ])
  })

  it('answers stale when another table changed the lines since the page loaded (AC-10)', async () => {
    const shown = await started(tick())
    expect(shown.pending).toEqual([])
    // An undone change gives no line: the org number back and forth.
    for (const org of ['923456783', '974760673']) {
      const { rows } = await dbs.owner.query<{ version: number }>(
        'select version from school where id = $1',
        [s.id],
      )
      const saved = await asLeader((tx) =>
        saveSchoolIdentity(tx, {
          ...actor(tick()),
          version: rows[0]?.version ?? 0,
          displayName: 'Nord Trafikkskole',
          legalName: undefined,
          orgNumber: org,
          approvalReference: undefined,
        }),
      )
      expect(saved.ok).toBe(true)
    }
    const same = await started(tick())
    expect(same.pending).toEqual([])
    // A teacher typed in after the page loaded.
    const late = await fx.member({ schoolId: s.id })
    const now = tick()
    expect(
      await asLeader((tx) =>
        markChangeNoticeSent(tx, { ...actor(now), linesKey: same.linesKey }),
      ),
    ).toEqual({ ok: false, error: 'stale' })
    const fresh = await started(tick())
    expect(fresh.pending).toEqual([
      expect.objectContaining({ kind: 'staff_started', memberId: late }),
    ])
    // Not a line of the list: dismissing it answers stale; a gone entry does too.
    expect(
      await asLeader((tx) =>
        dismissChangeLine(tx, {
          ...actor(tick()),
          lineKey: 'manual|x|none',
          reason: 'Nei',
        }),
      ),
    ).toEqual({ ok: false, error: 'stale' })
    await dbs.owner.query(
      `update member set status = 'deactivated', deactivated_at = now() where id = $1`,
      [late],
    )
  })

  it('never changes a letter or an attached entry, on any role (AC-15)', async () => {
    const update = sql`update change_notice set kind = 'sent' where school_id = ${s.id}`
    const remove = sql`delete from change_notice where school_id = ${s.id}`
    expect(await stateAs(leaderAccount, update)).toBe('42501')
    expect(await stateAs(leaderAccount, remove)).toBe('42501')
    // The app role may write only `notice_id`, sees no attached entry to delete (the policies), and
    // the trigger holds for the owner.
    const entryText = sql`update change_notice_entry set text = 'Annet' where school_id = ${s.id}`
    expect(await stateAs(leaderAccount, entryText)).toBe('42501')
    const entryDelete = sql`delete from change_notice_entry where school_id = ${s.id} returning id`
    expect((await asLeader((tx) => tx.execute(entryDelete))).rows).toEqual([])
    const ownerCode = await sqlState(
      dbs.owner.query(
        `update change_notice_entry set text = 'Annet' where school_id = $1`,
        [s.id],
      ),
    )
    expect(ownerCode).toBe('23514')
    const ownerDetach = await sqlState(
      dbs.owner.query(
        `update change_notice_entry set notice_id = null where school_id = $1`,
        [s.id],
      ),
    )
    expect(ownerDetach).toBe('23514')
    expect(
      await sqlState(
        dbs.owner.query('delete from change_notice where school_id = $1', [
          s.id,
        ]),
      ),
    ).toBe('23514')
    expect(
      await sqlState(
        dbs.owner.query(
          'delete from change_notice_entry where school_id = $1',
          [s.id],
        ),
      ),
    ).toBe('23514')
  })

  it('prunes letters over five years but keeps each school newest one (AC-17)', async () => {
    const old = await fx.school()
    const oldLeader = await fx.member({
      schoolId: old.id,
      role: 'faglig_leder',
      status: 'no_login',
    })
    const insert = (kind: string, age: string) =>
      dbs.owner.query<{ id: string }>(
        `insert into change_notice (school_id, actor_member_id, kind, state, lines, created_at)
         values ($1, $2, $3, '{}', '{"v":1,"lines":[]}', now() - interval '${age}')
         returning id`,
        [old.id, oldLeader, kind],
      )
    const baseline = (await insert('baseline', '7 years')).rows[0]?.id
    const sent = (await insert('sent', '6 years')).rows[0]?.id
    await dbs.owner.query(
      `insert into change_notice_entry (school_id, actor_member_id, kind, notice_id, topic,
         happened_on, text, created_at)
       values ($1, $2, 'manual', $3, 'other', date '2020-01-01', 'Noe',
         now() - interval '7 years')`,
      [old.id, oldLeader, baseline],
    )
    const counts = await pruneAuditLog(dbs.platform.db)
    expect(counts.changeNoticesDeleted).toBeGreaterThanOrEqual(1)
    expect(counts.changeNoticeEntriesDeleted).toBeGreaterThanOrEqual(1)
    const { rows } = await dbs.owner.query<{ id: string }>(
      'select id from change_notice where school_id = $1',
      [old.id],
    )
    expect(rows.map((r) => r.id)).toEqual([sent])
    // This school's fresh letters stay.
    const { rows: kept } = await dbs.owner.query(
      'select 1 from change_notice where school_id = $1',
      [s.id],
    )
    expect(kept).toHaveLength(2)
  })
})
