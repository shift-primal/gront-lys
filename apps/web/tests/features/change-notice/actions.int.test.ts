import {
  addChangeEntryForm,
  dismissLineForm,
  markSentForm,
} from '@gront-lys/core/notice'
import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from '../../../../../packages/db/tests/support/test-db.ts'
import {
  runSchoolAction,
  type SchoolDeps,
} from '../../../src/features/access/school-fn.ts'
import {
  addChangeEntryAction,
  dismissChangeLineAction,
  getChangeNoticeAction,
  markChangeNoticeSentAction,
  removeChangeEntryAction,
  startChangeNoticeAction,
} from '../../../src/features/change-notice/actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0038 through the school handler: only the active faglig leder reaches the page and its
// writes (AC-1), a closed school answers `read_only`, and the page's flow from the starting point
// to a letter marked sent (AC-2, AC-7 to AC-11).
describe.skipIf(!testEnv)('the change notice actions', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let closed: { id: string; slug: string }
  let leaderUser: string
  let teacherUser: string
  let deputyUser: string
  let officeUser: string
  let teacher: string
  const base = Date.now()
  let step = 0
  // Each call a minute after the last, so the logs order after the rows they follow.
  const tick = () => new Date(base + ++step * 60_000)

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    closed = await fx.school('closed')
    leaderUser = await fx.user()
    for (const s of [school, closed]) {
      await fx.member({
        schoolId: s.id,
        userId: leaderUser,
        role: 'faglig_leder',
      })
    }
    teacherUser = await fx.user()
    teacher = await fx.member({ schoolId: school.id, userId: teacherUser })
    deputyUser = await fx.user()
    await fx.member({
      schoolId: school.id,
      userId: deputyUser,
      role: 'deputy_lead',
    })
    officeUser = await fx.user()
    await fx.member({
      schoolId: school.id,
      userId: officeUser,
      role: 'office',
    })
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  const deps = (userId: string): SchoolDeps => ({
    db: dbs.app.db,
    resolveSession: async () => signedInAs(userId),
    logger: { warn: () => {} },
  })

  const read = (userId: string, slug = school.slug) =>
    runSchoolAction(deps(userId), {
      action: 'school.viewInfo',
      hideForbidden: true,
      data: { slug },
      handler: (ctx) => getChangeNoticeAction(ctx, tick()),
    })

  const start = (userId: string, slug = school.slug) =>
    runSchoolAction(deps(userId), {
      action: 'school.editInfo',
      hideForbidden: true,
      data: { slug },
      handler: (ctx) => startChangeNoticeAction(ctx, tick()),
    })

  async function leaderRead() {
    const answer = await read(leaderUser)
    if (!answer.ok) throw new Error(answer.error)
    return answer.value
  }

  it('answers not found to a teacher, a deputy and an office person', async () => {
    for (const user of [teacherUser, deputyUser, officeUser]) {
      expect(await read(user)).toEqual({ ok: false, error: 'not_found' })
      expect(await start(user)).toEqual({ ok: false, error: 'not_found' })
    }
  })

  it('answers read only to every write in a closed school', async () => {
    const page = await read(leaderUser, closed.slug)
    if (!page.ok) throw new Error(page.error)
    expect(page.value.readOnly).toBe(true)
    expect(await start(leaderUser, closed.slug)).toEqual({
      ok: false,
      error: 'read_only',
    })
  })

  it('goes from the starting point to a letter marked sent', async () => {
    expect((await leaderRead()).started).toBe(false)
    expect(await start(leaderUser)).toEqual({ ok: true, value: undefined })

    // The teacher leaves: a staff line, named.
    await dbs.owner.query(
      `update member set status = 'deactivated', deactivated_at = now() where id = $1`,
      [teacher],
    )
    const withLeave = await leaderRead()
    expect(withLeave.lines.map((l) => l.kind)).toEqual(['staff_left'])
    expect(withLeave.names[teacher]).toBe('Test Testesen')

    // A manual entry outside its date range is refused; inside it is a line.
    const entry = (happenedOn: string) =>
      runSchoolAction(deps(leaderUser), {
        action: 'school.editInfo',
        hideForbidden: true,
        data: {
          slug: school.slug,
          ...addChangeEntryForm.parse({
            topic: 'opening_hours_changed',
            happenedOn,
            text: ' Åpent til 18 på torsdager ',
          }),
        },
        handler: (ctx) => addChangeEntryAction(ctx, tick()),
      })
    expect(await entry('2020-01-01')).toEqual({
      ok: false,
      error: 'out_of_range',
    })
    expect(await entry(withLeave.today)).toEqual({ ok: true, value: undefined })
    const withEntry = await leaderRead()
    const manual = withEntry.lines.find((l) => l.kind === 'manual')
    expect(manual).toMatchObject({ text: 'Åpent til 18 på torsdager' })

    // Dismiss the leave, then undo it.
    const leave = withEntry.lines.find((l) => l.kind === 'staff_left')
    const dismissed = await runSchoolAction(deps(leaderUser), {
      action: 'school.editInfo',
      hideForbidden: true,
      data: {
        slug: school.slug,
        ...dismissLineForm.parse({
          lineKey: leave?.key,
          reason: 'Var bare vikar',
        }),
      },
      handler: (ctx) => dismissChangeLineAction(ctx, tick()),
    })
    expect(dismissed.ok).toBe(true)
    const afterDismiss = await leaderRead()
    expect(afterDismiss.dismissed.map((d) => d.reason)).toEqual([
      'Var bare vikar',
    ])
    const undo = await runSchoolAction(deps(leaderUser), {
      action: 'school.editInfo',
      hideForbidden: true,
      data: { slug: school.slug, entryId: afterDismiss.dismissed[0]?.id ?? '' },
      handler: (ctx) => removeChangeEntryAction(ctx, tick()),
    })
    expect(undo.ok).toBe(true)

    // Mark sent with the key the page loaded.
    const shown = await leaderRead()
    const sent = await runSchoolAction(deps(leaderUser), {
      action: 'school.editInfo',
      hideForbidden: true,
      data: {
        slug: school.slug,
        ...markSentForm.parse({ linesKey: shown.linesKey, confirmed: true }),
      },
      handler: (ctx) => markChangeNoticeSentAction(ctx, tick()),
    })
    expect(sent).toEqual({ ok: true, value: undefined })
    const after = await leaderRead()
    expect(after.lines).toEqual([])
    expect(after.history.map((h) => [h.kind, h.lineCount])).toEqual([
      ['sent', 2],
      ['baseline', 0],
    ])
  })
})
