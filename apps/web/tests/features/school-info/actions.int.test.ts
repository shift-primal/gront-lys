import { schoolIdentityForm } from '@gront-lys/core/tenancy'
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
  addOfferedClassAction,
  getSchoolInfoAction,
  removeOfferedClassAction,
  saveSchoolIdentityAction,
  setClassTeaDateAction,
} from '../../../src/features/school-info/actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0011 through the school handler: who may read and write the page (AC-1), the Oslo day the
// server works out (AC-10, AC-11), and a closed school answering `read_only` (AC-1).
describe.skipIf(!testEnv)('the school page actions', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let closed: { id: string; slug: string }
  let leaderUser: string
  let teacherUser: string
  let deputyUser: string
  let officeUser: string
  // 23:30 UTC on 5 October is 01:30 on 6 October in Oslo (summer time).
  const now = new Date('2026-10-05T23:30:00Z')

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    closed = await fx.school('closed')
    leaderUser = await fx.user()
    await fx.member({
      schoolId: school.id,
      userId: leaderUser,
      role: 'faglig_leder',
    })
    await fx.member({
      schoolId: closed.id,
      userId: leaderUser,
      role: 'faglig_leder',
    })
    teacherUser = await fx.user()
    await fx.member({ schoolId: school.id, userId: teacherUser })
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
      handler: (ctx) => getSchoolInfoAction(ctx, now),
    })

  const saveIdentity = (userId: string, slug: string, version: number) =>
    runSchoolAction(deps(userId), {
      action: 'school.editInfo',
      hideForbidden: true,
      data: {
        slug,
        ...schoolIdentityForm.parse({
          version,
          displayName: 'Nord Trafikkskole',
          orgNumber: '910 000 004',
          legalName: ' Nord AS ',
        }),
      },
      handler: (ctx) => saveSchoolIdentityAction(ctx, now),
    })

  it('shows the leader the sections, the classes still to add and today in Oslo', async () => {
    const answer = await read(leaderUser)
    if (!answer.ok) throw new Error(answer.error)
    expect(answer.value.today).toBe('2026-10-06')
    expect(answer.value.readOnly).toBe(false)
    expect(answer.value.info.orgNumber).toBe('910000004')
    expect(answer.value.classes).toEqual([])
    expect(answer.value.addableClasses.length).toBeGreaterThan(1)
  })

  it('answers not found to a teacher, a deputy and an office person, on the read and the write', async () => {
    for (const user of [teacherUser, deputyUser, officeUser]) {
      expect(await read(user)).toEqual({ ok: false, error: 'not_found' })
      expect(await saveIdentity(user, school.slug, 1)).toEqual({
        ok: false,
        error: 'not_found',
      })
    }
  })

  it('saves a section and trims what it stores', async () => {
    const before = await read(leaderUser)
    if (!before.ok) throw new Error(before.error)
    const saved = await saveIdentity(
      leaderUser,
      school.slug,
      before.value.info.version,
    )
    expect(saved).toEqual({
      ok: true,
      value: { version: before.value.info.version + 1 },
    })
    const after = await read(leaderUser)
    if (!after.ok) throw new Error(after.error)
    expect(after.value.info.legalName).toBe('Nord AS')
    expect(after.value.info.displayName).toBe('Nord Trafikkskole')
  })

  it('works out the Oslo day on the server for a class and its TEA date', async () => {
    const options = await read(leaderUser)
    if (!options.ok) throw new Error(options.error)
    const code = options.value.addableClasses[0]?.code ?? ''
    // Oslo is already on the 6th; the 7th is the future.
    const future = await runSchoolAction(deps(leaderUser), {
      action: 'school.editInfo',
      hideForbidden: true,
      data: { slug: school.slug, classCode: code, offeredFrom: '2026-10-07' },
      handler: (ctx) => addOfferedClassAction(ctx, now),
    })
    expect(future).toEqual({ ok: false, error: 'in_future' })
    const added = await runSchoolAction(deps(leaderUser), {
      action: 'school.editInfo',
      hideForbidden: true,
      data: { slug: school.slug, classCode: code, offeredFrom: '2026-10-06' },
      handler: (ctx) => addOfferedClassAction(ctx, now),
    })
    expect(added.ok).toBe(true)
    const listed = await read(leaderUser)
    if (!listed.ok) throw new Error(listed.error)
    const row = listed.value.classes[0]
    if (!row) throw new Error('no class')
    const seen = await runSchoolAction(deps(leaderUser), {
      action: 'school.editInfo',
      hideForbidden: true,
      data: {
        slug: school.slug,
        id: row.id,
        version: row.version,
        confirmedOn: '2026-10-06',
      },
      handler: (ctx) => setClassTeaDateAction(ctx, now),
    })
    expect(seen).toEqual({ ok: true, value: { version: row.version + 1 } })
    const removed = await runSchoolAction(deps(leaderUser), {
      action: 'school.editInfo',
      hideForbidden: true,
      data: {
        slug: school.slug,
        id: row.id,
        version: row.version + 1,
        removedOn: '2026-10-06',
        reason: 'Lagt til ved en feil',
      },
      handler: (ctx) => removeOfferedClassAction(ctx, now),
    })
    expect(removed.ok).toBe(true)
  })

  it('shows a closed school read only to its leader, and refuses every write', async () => {
    const answer = await read(leaderUser, closed.slug)
    if (!answer.ok) throw new Error(answer.error)
    expect(answer.value.readOnly).toBe(true)
    expect(await saveIdentity(leaderUser, closed.slug, 1)).toEqual({
      ok: false,
      error: 'read_only',
    })
  })
})
