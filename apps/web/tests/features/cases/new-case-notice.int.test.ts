import { randomUUID } from 'node:crypto'
import { newCaseEmailsPerDay } from '@gront-lys/core/cases'
import { addDays, osloDay } from '@gront-lys/core/oslo'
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
  caseByReferenceAction,
  type NewCaseNoticeDeps,
  type ReportData,
  reportDeviationAction,
} from '../../../src/features/cases/actions.ts'
import {
  createTeaDeviationAction,
  type TeaReportData,
} from '../../../src/features/tea/actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0037 on the app role, under RLS: a report by anyone but the faglig leder queues one
// `new_case` email to the leader in the report's own transaction, with typed fields only; the
// leader's own report, a replay, a school with no leader and a deployment with no email queue
// nothing; a rolled back report leaves no email; and the leader can open what the email links to.
describe.skipIf(!testEnv)('the faglig leder’s new case email', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let leaderless: { id: string; slug: string }
  const users: Record<string, string> = {}
  const deliveryIds: string[] = []
  const today = osloDay(new Date())
  const trainingOn = addDays(today, -1)

  function user(name: string): string {
    const value = users[name]
    if (!value) throw new Error(`no ${name}`)
    return value
  }

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    for (const [name, role] of Object.entries({
      leader: 'faglig_leder',
      deputy: 'deputy_lead',
      office: 'office',
      teacher: 'teacher',
    })) {
      users[name] = await fx.user()
      await fx.member({ schoolId: school.id, userId: user(name), role })
    }
    leaderless = await fx.school()
    users.alone = await fx.user()
    await fx.member({
      schoolId: leaderless.id,
      userId: user('alone'),
      role: 'teacher',
    })
  })

  afterAll(async () => {
    if (deliveryIds.length > 0) {
      await dbs?.owner.query(
        `delete from graphile_worker._private_jobs j
           using graphile_worker._private_tasks t
           where t.id = j.task_id and t.identifier = 'send_email'
             and j.payload->>'deliveryId' = any ($1)`,
        [deliveryIds],
      )
    }
    await dbs?.owner.query('delete from rate_limit where key = $1', [
      `new-case-email:${school?.id}`,
    ])
    await fx?.cleanup()
    await dbs?.end()
  })

  function deps(name: string): SchoolDeps {
    return {
      db: dbs.app.db,
      resolveSession: async () => signedInAs(user(name)),
      logger: { warn: () => {} },
    }
  }

  // A fresh delivery id per report, remembered so the test can find (and remove) its job.
  function notice(emailEnabled = true): NewCaseNoticeDeps & { ids: string[] } {
    const ids: string[] = []
    return {
      emailEnabled,
      newDeliveryId: () => {
        const id = randomUUID()
        ids.push(id)
        deliveryIds.push(id)
        return id
      },
      ids,
    }
  }

  function tea(extra: Partial<TeaReportData> = {}) {
    const n = notice()
    const data: TeaReportData = {
      slug: school.slug,
      id: randomUUID(),
      category: 'not_registered',
      classCode: 'B',
      studentReference: '40213',
      trainingOn,
      foundOn: today,
      foundWhere: 'reporting',
      registrationType: 'ordinary',
      ...extra,
    }
    return { n, data }
  }

  async function reportTea(
    name: string,
    data: TeaReportData,
    n: NewCaseNoticeDeps,
  ) {
    const answer = await runSchoolAction(deps(name), {
      action: 'case.create',
      data,
      handler: (ctx) => createTeaDeviationAction(ctx, n),
    })
    if (!answer.ok) throw new Error(String(answer.error))
    return answer.value.reference
  }

  function deviation(slug = school.slug): ReportData {
    return {
      slug,
      id: randomUUID(),
      category: 'near_miss',
      title: 'Glemte speilkontroll',
      text: 'Elev E-4821',
    }
  }

  async function reportDeviation(
    name: string,
    data: ReportData,
    n: NewCaseNoticeDeps,
  ) {
    return runSchoolAction(deps(name), {
      action: 'case.create',
      data,
      handler: (ctx) => reportDeviationAction(ctx, n),
    })
  }

  async function deliveries(ids: readonly string[]) {
    const { rows } = await dbs.owner.query<{
      id: string
      template: string
      status: string
      school_id: string
      user_id: string
    }>(
      'select id, template, status, school_id, user_id from email_delivery where id = any ($1)',
      [ids],
    )
    return rows
  }

  async function jobs(ids: readonly string[]) {
    const { rows } = await dbs.owner.query<{
      payload: Record<string, unknown>
    }>(
      `select j.payload from graphile_worker._private_jobs j
         join graphile_worker._private_tasks t on t.id = j.task_id
         where t.identifier = 'send_email' and j.payload->>'deliveryId' = any ($1)`,
      [ids],
    )
    return rows.map((r) => r.payload)
  }

  async function leaderEmail(): Promise<string> {
    const { rows } = await dbs.owner.query<{ email: string }>(
      'select email from "user" where id = $1',
      [user('leader')],
    )
    return rows[0]?.email ?? ''
  }

  it('a teacher’s TEA avvik queues one email to the leader with the kind, reference and four day deadline (AC-1, AC-3, AC-5)', async () => {
    const { n, data } = tea()
    const reference = await reportTea('teacher', data, n)

    expect(n.ids).toHaveLength(1)
    const [row] = await deliveries(n.ids)
    expect(row).toMatchObject({
      template: 'new_case',
      status: 'queued',
      school_id: school.id,
      user_id: user('leader'),
    })
    expect(await jobs(n.ids)).toEqual([
      {
        deliveryId: n.ids[0],
        to: await leaderEmail(),
        template: 'new_case',
        fields: {
          schoolName: expect.any(String),
          slug: school.slug,
          caseType: 'tea_deviation',
          reference,
          dueOn: addDays(trainingOn, 4),
        },
      },
    ])
  })

  it('carries nothing from the report itself: no title, text, class, student or names (AC-5)', async () => {
    const { n, data } = tea()
    await reportTea('office', data, n)
    const [payload] = await jobs(n.ids)
    expect(Object.keys(payload?.fields ?? {}).sort()).toEqual([
      'caseType',
      'dueOn',
      'reference',
      'schoolName',
      'slug',
    ])
    const text = JSON.stringify(payload)
    for (const word of ['40213', '"B"', 'not_registered', 'reporting']) {
      expect(text).not.toContain(word)
    }
  })

  it('a deputy’s or the office’s avvik emails the leader, with no deadline when it has none (AC-1, AC-5)', async () => {
    for (const name of ['deputy', 'office']) {
      const n = notice()
      const answer = await reportDeviation(name, deviation(), n)
      expect(answer.ok).toBe(true)
      const [payload] = await jobs(n.ids)
      expect(payload?.fields).toEqual({
        schoolName: expect.any(String),
        slug: school.slug,
        caseType: 'deviation',
        reference: answer.ok ? answer.value.reference : '',
      })
    }
  })

  it('the leader’s own report queues nothing (AC-2)', async () => {
    const { n, data } = tea()
    await reportTea('leader', data, n)
    const d = notice()
    expect((await reportDeviation('leader', deviation(), d)).ok).toBe(true)
    const ids = [...n.ids, ...d.ids]
    expect(await deliveries(ids)).toEqual([])
    expect(await jobs(ids)).toEqual([])
  })

  it('a replayed report queues no second email (AC-2)', async () => {
    const { n, data } = tea()
    const first = await reportTea('teacher', data, n)
    const again = await reportTea('teacher', data, n)
    expect(again).toBe(first)
    expect(n.ids).toHaveLength(1)
    expect(await jobs(n.ids)).toHaveLength(1)
  })

  it('a school with no active faglig leder, or a deployment with no email, queues nothing (AC-2)', async () => {
    const n = notice()
    expect(
      (await reportDeviation('alone', deviation(leaderless.slug), n)).ok,
    ).toBe(true)
    expect(await deliveries(n.ids)).toEqual([])
    expect(await jobs(n.ids)).toEqual([])

    const off = notice(false)
    expect((await reportDeviation('teacher', deviation(), off)).ok).toBe(true)
    expect(off.ids).toEqual([])
  })

  it('a report rolled back after the email was queued leaves neither the case nor the email (AC-3)', async () => {
    const { n, data } = tea()
    await expect(
      runSchoolAction(deps('teacher'), {
        action: 'case.create',
        data,
        handler: async (ctx) => {
          await createTeaDeviationAction(ctx, n)
          throw new Error('rolled back on purpose')
        },
      }),
    ).rejects.toThrow('rolled back on purpose')
    expect(n.ids).toHaveLength(1)
    expect(await deliveries(n.ids)).toEqual([])
    expect(await jobs(n.ids)).toEqual([])
    const { rows } = await dbs.owner.query(
      'select 1 from case_file where id = $1',
      [data.id],
    )
    expect(rows).toEqual([])
  })

  it('a school past its daily number of new case emails gets no more, and the report still saves (AC-9)', async () => {
    const key = `new-case-email:${school.id}`
    await dbs.owner.query(
      `insert into rate_limit (key, count, last_request) values ($1, $2, $3)
         on conflict (key) do update set count = excluded.count, last_request = excluded.last_request`,
      [key, newCaseEmailsPerDay, Date.now()],
    )
    try {
      const n = notice()
      const answer = await reportDeviation('teacher', deviation(), n)
      expect(answer.ok).toBe(true)
      expect(await deliveries(n.ids)).toEqual([])
      expect(await jobs(n.ids)).toEqual([])
    } finally {
      await dbs.owner.query('delete from rate_limit where key = $1', [key])
    }
  })

  it('the leader opens the case the email links to (AC-4)', async () => {
    const { n, data } = tea()
    const reference = await reportTea('teacher', data, n)
    const read = await runSchoolAction(deps('leader'), {
      action: 'case.read',
      data: { slug: school.slug, reference },
      handler: caseByReferenceAction,
    })
    expect(read.ok).toBe(true)
  })
})
