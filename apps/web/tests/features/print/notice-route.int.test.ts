import { addChangeEntryForm, markSentForm } from '@gront-lys/core/notice'
import { osloDay } from '@gront-lys/core/oslo'
import { extractText, getDocumentProxy } from 'unpdf'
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
  getChangeNoticeAction,
  markChangeNoticeSentAction,
  startChangeNoticeAction,
} from '../../../src/features/change-notice/actions.ts'
import { noticePrintSpec } from '../../../src/features/print/notice-spec.tsx'
import { renderQueue } from '../../../src/features/print/render-queue.ts'
import {
  type PrintDeps,
  printRoute,
} from '../../../src/features/print/route.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0038, milestone 2: the change notice letter through `printRoute`. The pending letter by the
// page's `linesKey` (AC-18), a sent letter again by its row (AC-19), and a Logg row for each
// (AC-20). Only the active faglig leder reaches it (AC-1).
describe.skipIf(!testEnv)('the change notice printout', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let leaderUser: string
  let teacherUser: string
  let officeUser: string
  let leaver: string
  const origin = 'http://localhost:3000'

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    leaderUser = await fx.user()
    await fx.member({
      schoolId: school.id,
      userId: leaderUser,
      role: 'faglig_leder',
    })
    teacherUser = await fx.user()
    leaver = await fx.member({ schoolId: school.id, userId: teacherUser })
    officeUser = await fx.user()
    await fx.member({ schoolId: school.id, userId: officeUser, role: 'office' })
    await dbs.owner.query(
      `update school set legal_name = 'Nordkjøring AS' where id = $1`,
      [school.id],
    )
    await dbs.owner.query(
      `insert into class_offered (school_id, class_code, offered_from, tea_confirmed_on)
       values ($1, 'B', '2026-01-01', '2026-01-10'), ($1, 'BE', '2026-01-01', '2026-01-10')`,
      [school.id],
    )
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

  async function page() {
    const answer = await runSchoolAction(deps(leaderUser), {
      action: 'school.viewInfo',
      hideForbidden: true,
      data: { slug: school.slug },
      handler: (ctx) => getChangeNoticeAction(ctx, new Date()),
    })
    if (!answer.ok) throw new Error(answer.error)
    return answer.value
  }

  const print = (
    userId: string | undefined,
    form: Record<string, string>,
    now = new Date(),
  ) =>
    printRoute(
      {
        db: dbs.app.db,
        resolveSession: async () => signedInAs(userId),
        now: () => now,
        origin,
        queue: renderQueue({ waitMs: 10_000, budgetMs: 20_000 }),
        logger: { warn: () => {}, info: () => {} },
        reportError: () => {},
      } satisfies PrintDeps,
      new Request(`${origin}/s/${school.slug}/utskrift/endringsmelding`, {
        method: 'POST',
        headers: { origin },
        body: new URLSearchParams(form),
      }),
      school.slug,
      noticePrintSpec,
    )

  async function textOf(answer: Response | 'not_found') {
    if (answer === 'not_found') throw new Error('not found')
    expect(answer.status).toBe(200)
    const pdf = await getDocumentProxy(
      new Uint8Array(await answer.arrayBuffer()),
    )
    const [, , width = 0, height = 0] = (await pdf.getPage(1)).view
    expect(height).toBeGreaterThan(width)
    return (await extractText(pdf, { mergePages: true })).text
  }

  const printRows = async () =>
    (
      await dbs.owner.query(
        `select subject_change_notice_id as notice from audit_event
         where school_id = $1 and kind = 'change_notice_printed' order by created_at`,
        [school.id],
      )
    ).rows.map((r: { notice: string | null }) => r.notice)

  it('answers not found before the starting point, and with no pending line', async () => {
    expect(await print(leaderUser, { linesKey: '0000000000000000' })).toBe(
      'not_found',
    )
    const started = await runSchoolAction(deps(leaderUser), {
      action: 'school.editInfo',
      hideForbidden: true,
      data: { slug: school.slug },
      handler: (ctx) => startChangeNoticeAction(ctx, new Date()),
    })
    expect(started.ok).toBe(true)
    const shown = await page()
    expect(shown.lines).toEqual([])
    expect(await print(leaderUser, { linesKey: '0000000000000000' })).toBe(
      'not_found',
    )
  })

  it('prints the pending letter for the key the page showed, and only for the leader (AC-1, AC-18, AC-20)', async () => {
    // A new legal name, a teacher who leaves, one who starts with class B, and a manual entry.
    await dbs.owner.query(
      `update school set legal_name = 'Nordkjøring Trafikkskole AS' where id = $1`,
      [school.id],
    )
    await dbs.owner.query(
      `update member set status = 'deactivated', deactivated_at = now() where id = $1`,
      [leaver],
    )
    const starter = await fx.member({ schoolId: school.id })
    await dbs.owner.query(
      `update member set given_name = 'Kari', family_name = 'Ny' where id = $1`,
      [starter],
    )
    const { rows } = await dbs.owner.query(
      `insert into class_authorisation (school_id, member_id, class_code)
       values ($1, $2, 'B') returning id`,
      [school.id, starter],
    )
    const leader = await dbs.owner.query(
      `select id from member where school_id = $1 and role = 'faglig_leder'`,
      [school.id],
    )
    await dbs.owner.query(
      `insert into class_authorisation_check (school_id, authorisation_id, shown, checked_on,
         valid_until, confirmed_by_member_id, confirmed_at)
       values ($1, $2, 'svv', '2026-01-01', '2099-12-31', $3, now())`,
      [school.id, rows[0].id, leader.rows[0].id],
    )
    // Only active authorisations count: an ended BE for Kari, and Ola's B whose check ran out.
    await dbs.owner.query(
      `insert into class_authorisation (school_id, member_id, class_code, ended_on)
       values ($1, $2, 'BE', '2026-02-01')`,
      [school.id, starter],
    )
    const expired = await fx.member({ schoolId: school.id })
    await dbs.owner.query(
      `update member set given_name = 'Ola', family_name = 'Utløpt' where id = $1`,
      [expired],
    )
    const old = await dbs.owner.query(
      `insert into class_authorisation (school_id, member_id, class_code)
       values ($1, $2, 'B') returning id`,
      [school.id, expired],
    )
    await dbs.owner.query(
      `insert into class_authorisation_check (school_id, authorisation_id, shown, checked_on,
         valid_until, confirmed_by_member_id, confirmed_at)
       values ($1, $2, 'svv', '2020-01-01', '2021-12-31', $3, now())`,
      [school.id, old.rows[0].id, leader.rows[0].id],
    )
    const added = await runSchoolAction(deps(leaderUser), {
      action: 'school.editInfo',
      hideForbidden: true,
      data: {
        slug: school.slug,
        ...addChangeEntryForm.parse({
          topic: 'opening_hours_changed',
          happenedOn: osloDay(new Date()),
          text: 'Åpent til 18 på torsdager',
        }),
      },
      handler: (ctx) => addChangeEntryAction(ctx, new Date()),
    })
    expect(added.ok).toBe(true)
    const shown = await page()
    expect(shown.lines.map((l) => l.kind).sort()).toEqual([
      'legal_name_changed',
      'manual',
      'staff_left',
      'staff_started',
      'staff_started',
    ])
    const linesKey = shown.linesKey ?? ''

    expect(await print(teacherUser, { linesKey })).toBe('not_found')
    expect(await print(officeUser, { linesKey })).toBe('not_found')

    const now = new Date()
    const answer = await print(leaderUser, { linesKey }, now)
    if (answer === 'not_found') throw new Error('not found')
    expect(answer.headers.get('content-disposition')).toBe(
      `attachment; filename="${school.slug}-endringsmelding-${osloDay(now)}.pdf"`,
    )
    const text = await textOf(answer)
    for (const words of [
      'Melding om endringer til Statens vegvesen',
      'Til: Statens vegvesen, Postboks 1010 Nordre Ål, 2605 Lillehammer',
      'Fra: Nordkjøring Trafikkskole AS, org.nr. 910000004',
      'Meldes straks etter trafikkopplæringsforskriften § 5-3 (6)',
      'Nytt foretaksnavn: Nordkjøring Trafikkskole AS (var Nordkjøring AS)',
      'Undervisningspersonell som begynner eller slutter (§ 5-3 (7))',
      'Kari Ny',
      'Fødselsnummer',
      'Klasser: B',
      'Ola Utløpt',
      'Ingen klasser registrert',
      'Slutter',
      'Andre endringer',
      'Åpent til 18 på torsdager',
      'Underskrift',
    ]) {
      expect(text).toContain(words)
    }
    expect(text).not.toContain('Sendt ')
    expect(text).not.toContain('Klasser: B, BE')
    expect(await printRows()).toEqual([null])

    // The lines changed since the page loaded: back to the page to reload.
    const stale = await print(leaderUser, { linesKey: '0000000000000000' })
    if (stale === 'not_found') throw new Error('not found')
    expect(stale.status).toBe(303)
    expect(stale.headers.get('location')).toBe(
      `/s/${school.slug}/skole/endringsmelding?utskrift=endret`,
    )
    expect(await printRows()).toEqual([null])
  })

  it('prints a sent letter again by its row, and nothing else (AC-19, AC-20)', async () => {
    const shown = await page()
    const sent = await runSchoolAction(deps(leaderUser), {
      action: 'school.editInfo',
      hideForbidden: true,
      data: {
        slug: school.slug,
        ...markSentForm.parse({ linesKey: shown.linesKey, confirmed: true }),
      },
      handler: (ctx) => markChangeNoticeSentAction(ctx, new Date()),
    })
    expect(sent.ok).toBe(true)
    const history = (await page()).history
    const [letter, baseline] = history
    if (!letter || !baseline) throw new Error('no history')
    expect(letter.kind).toBe('sent')

    // The old key no longer has lines behind it.
    expect(await print(leaderUser, { linesKey: shown.linesKey ?? '' })).toBe(
      'not_found',
    )
    expect(await print(leaderUser, { melding: baseline.id })).toBe('not_found')
    expect(
      await print(leaderUser, {
        melding: '00000000-0000-4000-8000-000000000000',
      }),
    ).toBe('not_found')
    expect(await print(teacherUser, { melding: letter.id })).toBe('not_found')

    const text = await textOf(await print(leaderUser, { melding: letter.id }))
    for (const words of [
      'Melding om endringer til Statens vegvesen',
      'Sendt ',
      'Avsender, navn og klasser slik de er registrert på utskriftsdagen.',
      'Nytt foretaksnavn: Nordkjøring Trafikkskole AS (var Nordkjøring AS)',
      'Kari Ny',
    ]) {
      expect(text).toContain(words)
    }
    expect(await printRows()).toEqual([null, letter.id])
  })
})
