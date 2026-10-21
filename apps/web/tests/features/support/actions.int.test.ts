import { afterAll, beforeAll, describe, expect, it } from 'vitest'
import {
  connectTestDbs,
  createFixture,
  type Fixture,
  type TestDbs,
  testEnv,
} from '../../../../../packages/db/tests/support/test-db.ts'
import { runAccountAction } from '../../../src/features/access/account-fn.ts'
import { runSchoolAction } from '../../../src/features/access/school-fn.ts'
import {
  createReportThrottle,
  type FeedbackEvent,
  type ReportDeps,
  sendProblemReport,
} from '../../../src/features/support/actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0031, AC-4 to AC-7: what one report sends, through both handler pairs on the app role.
describe.skipIf(!testEnv)('sendProblemReport', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let teacherUser: string
  let teacher: string

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    teacherUser = await fx.user()
    teacher = await fx.member({ schoolId: school.id, userId: teacherUser })
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function reportDeps(delivered = true) {
    const sent: FeedbackEvent[] = []
    const deps: ReportDeps = {
      sink: {
        send: async (event) => {
          sent.push(event)
          return delivered
        },
      },
      throttle: createReportThrottle(),
      now: () => new Date('2026-10-21T12:00:00Z'),
    }
    return { deps, sent }
  }

  const report = {
    text: 'Lagre gjør ingenting. Se https://x.no/tilbakestill-passord?token=abc123',
    path: '/s/skole/innboks',
    wantsReply: false,
  }

  function inSchool(deps: ReportDeps, userId: string, wantsReply = false) {
    return runSchoolAction(
      {
        db: dbs.app.db,
        resolveSession: async () => signedInAs(userId),
        logger: { warn: () => {} },
      },
      {
        action: 'support.report',
        data: { slug: school.slug, ...report, wantsReply },
        handler: ({ tx, scope, data }) =>
          sendProblemReport(deps, {
            tx,
            userId,
            report: data,
            school: {
              slug: data.slug,
              schoolId: scope.schoolId,
              memberId: scope.memberId,
              role: scope.role,
            },
          }),
      },
    )
  }

  it('sends the scrubbed text, the path and the school tags, with no address by default', async () => {
    const { deps, sent } = reportDeps()
    expect(await inSchool(deps, teacherUser)).toEqual({ ok: true })
    expect(sent).toEqual([
      {
        message:
          'Lagre gjør ingenting. Se https://x.no/tilbakestill-passord?token=[redacted]',
        url: '/s/skole/innboks',
        email: undefined,
        tags: {
          area: 'school',
          account_id: teacherUser,
          school: school.slug,
          school_id: school.id,
          member_id: teacher,
          role: 'teacher',
        },
      },
    ])
  })

  it('adds the account’s own address only when a reply is wanted', async () => {
    const { deps, sent } = reportDeps()
    await inSchool(deps, teacherUser, true)
    expect(sent[0]?.email).toMatch(/^test-.+@example\.no$/)
  })

  it('sends with the account only outside a school', async () => {
    const { deps, sent } = reportDeps()
    const userId = await fx.user()
    const result = await runAccountAction(
      { db: dbs.app.db, resolveSession: async () => signedInAs(userId) },
      {
        data: { ...report, wantsReply: true },
        requiresTwoFactor: false,
        handler: ({ tx, data }) =>
          sendProblemReport(deps, { tx, userId, report: data }),
      },
    )
    expect(result).toEqual({ ok: true })
    expect(sent[0]?.tags).toEqual({ area: 'account', account_id: userId })
    expect(sent[0]?.email).toMatch(/@example\.no$/)
  })

  it('answers too_many on the sixth report in ten minutes, and sends nothing', async () => {
    const { deps, sent } = reportDeps()
    for (let i = 0; i < 5; i++) {
      expect(await inSchool(deps, teacherUser)).toEqual({ ok: true })
    }
    expect(await inSchool(deps, teacherUser)).toEqual({
      ok: false,
      error: 'too_many',
    })
    expect(sent).toHaveLength(5)
  })

  it('answers unavailable when the sink could not send', async () => {
    const { deps } = reportDeps(false)
    expect(await inSchool(deps, teacherUser)).toEqual({
      ok: false,
      error: 'unavailable',
    })
  })

  it('refuses someone outside the school before anything is sent', async () => {
    const { deps, sent } = reportDeps()
    const result = await inSchool(deps, await fx.user())
    expect(result).toEqual({ ok: false, error: 'not_found' })
    expect(sent).toEqual([])
  })
})
