import { randomUUID } from 'node:crypto'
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
  type CasePageData,
  caseByReferenceAction,
  reportDeviationAction,
  saveDeviationSectionAction,
} from '../../../src/features/cases/actions.ts'
import {
  type AddEntryData,
  addDeviationEntryAction,
  changeCasePersonAction,
  shareCaseEntryAction,
} from '../../../src/features/cases/entry-actions.ts'
import { signedInAs } from '../../support/signed-in'

// Spec 0018, AC-5, AC-7 to AC-10, AC-15 on the app role, under RLS: the suggestion, adding the
// affected teacher, entries and sharing, the three document sections, and what the affected
// teacher may and may not see.
describe.skipIf(!testEnv)('the deviation sections on the app role', () => {
  let dbs: TestDbs
  let fx: Fixture
  let school: { id: string; slug: string }
  let leaderUser: string
  let reporterUser: string
  let colleagueUser: string
  let officeUser: string
  let colleague: string
  let office: string
  let former: string
  let anonymised: string
  let stranger: string
  let reference: string

  beforeAll(async () => {
    dbs = connectTestDbs()
    fx = createFixture(dbs.owner)
    school = await fx.school()
    const other = await fx.school()
    leaderUser = await fx.user()
    await fx.member({
      schoolId: school.id,
      userId: leaderUser,
      role: 'faglig_leder',
    })
    reporterUser = await fx.user()
    await fx.member({ schoolId: school.id, userId: reporterUser })
    colleagueUser = await fx.user()
    colleague = await fx.member({ schoolId: school.id, userId: colleagueUser })
    officeUser = await fx.user()
    office = await fx.member({
      schoolId: school.id,
      userId: officeUser,
      role: 'office',
    })
    former = await fx.member({ schoolId: school.id, status: 'deactivated' })
    anonymised = await fx.member({ schoolId: school.id, anonymised: true })
    stranger = await fx.member({
      schoolId: other.id,
      userId: await fx.user(),
      role: 'faglig_leder',
    })
  })

  afterAll(async () => {
    await fx?.cleanup()
    await dbs?.end()
  })

  function deps(userId: string): SchoolDeps {
    return {
      db: dbs.app.db,
      resolveSession: async () => signedInAs(userId),
      logger: { warn: () => {} },
    }
  }

  async function page(userId: string): Promise<CasePageData | undefined> {
    const read = await runSchoolAction(deps(userId), {
      action: 'case.read',
      data: { slug: school.slug, reference },
      handler: caseByReferenceAction,
    })
    return read.ok ? read.value : undefined
  }

  async function caseId(): Promise<string> {
    const at = await page(leaderUser)
    if (!at) throw new Error('the leader reads every case')
    return at.caseId
  }

  function person(userId: string, memberId: string, add: boolean, id: string) {
    return runSchoolAction(deps(userId), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId: id,
        memberId,
        role: 'affected' as const,
        add,
      },
      handler: changeCasePersonAction,
    })
  }

  function entry(
    userId: string,
    input: Omit<AddEntryData, 'slug' | 'caseId' | 'id'> & { id?: string },
    id: string,
  ) {
    return runSchoolAction(deps(userId), {
      action: 'case.update',
      data: { slug: school.slug, caseId: id, id: randomUUID(), ...input },
      handler: addDeviationEntryAction,
    })
  }

  function share(
    userId: string,
    input: { key: string; entryEventId: string; shared: boolean },
    id: string,
  ) {
    return runSchoolAction(deps(userId), {
      action: 'case.update',
      data: { slug: school.slug, caseId: id, ...input },
      handler: shareCaseEntryAction,
    })
  }

  function document(
    userId: string,
    key: string,
    content: Record<string, unknown>,
    id: string,
    expectedSectionVersion?: number,
  ) {
    return runSchoolAction(deps(userId), {
      action: 'case.update',
      data: {
        slug: school.slug,
        caseId: id,
        key,
        content,
        expectedSectionVersion,
      },
      handler: saveDeviationSectionAction,
    })
  }

  async function kinds(id: string): Promise<string[]> {
    const { rows } = await dbs.owner.query(
      'select kind from case_event where case_id = $1 order by created_at, id',
      [id],
    )
    return rows.map((r: { kind: string }) => r.kind)
  }

  it('shows the suggestion to the leader only, and puts nobody on the case for it (AC-5, AC-15)', async () => {
    const answer = await runSchoolAction(deps(reporterUser), {
      action: 'case.create',
      data: {
        slug: school.slug,
        id: randomUUID(),
        category: 'near_miss',
        title: 'Nesten kollisjon',
        text: 'Elev E-4821 bremset for sent.',
        suggestedAffectedMemberId: colleague,
      },
      handler: reportDeviationAction,
    })
    if (!answer.ok) throw new Error('the report goes through')
    reference = answer.value.reference
    const asLeader = await page(leaderUser)
    expect(asLeader?.suggestedAffected).toBe(colleague)
    expect(asLeader?.people.map((p) => p.role)).toEqual(['reporter'])
    // The reporter reads the description but may not add people, so sees no suggestion.
    const asReporter = await page(reporterUser)
    expect(asReporter?.suggestedAffected).toBeUndefined()
    expect(asReporter?.description?.suggestedAffectedMemberId).toBe(colleague)
    // The suggested colleague is not on the case, so cannot open it.
    expect(await page(colleagueUser)).toBeUndefined()
  })

  it('gives the leader every new section, empty, and the reporter none of them (AC-7 to AC-10, AC-15)', async () => {
    const asLeader = await page(leaderUser)
    expect(asLeader?.entrySections.map((s) => s.key)).toEqual([
      'facts',
      'statements',
    ])
    expect(asLeader?.entrySections.every((s) => s.canAdd && s.canShare)).toBe(
      true,
    )
    expect(asLeader?.parties).toEqual({
      version: undefined,
      content: undefined,
      canSave: true,
    })
    expect(asLeader?.assessment?.canSave).toBe(true)
    expect(asLeader?.conclusion?.canSave).toBe(true)
    const asReporter = await page(reporterUser)
    expect(asReporter?.entrySections).toEqual([])
    expect(asReporter?.parties).toBeUndefined()
    expect(asReporter?.assessment).toBeUndefined()
    expect(asReporter?.conclusion).toBeUndefined()
  })

  it('refuses the reporter every new write, and writes nothing (AC-15)', async () => {
    const id = await caseId()
    const before = await kinds(id)
    expect(await person(reporterUser, colleague, true, id)).toMatchObject({
      ok: false,
      error: 'forbidden',
    })
    expect(
      await entry(reporterUser, { key: 'facts', content: { text: 'X' } }, id),
    ).toMatchObject({ ok: false, error: 'forbidden' })
    expect(
      await document(
        reporterUser,
        'conclusion',
        { text: 'X', outcome: 'confirmed' },
        id,
      ),
    ).toMatchObject({ ok: false, error: 'forbidden' })
    expect(await kinds(id)).toEqual(before)
  })

  it('refuses to add a deactivated, office or unknown member as affected (AC-5, AC-6)', async () => {
    const id = await caseId()
    const before = await kinds(id)
    for (const memberId of [former, office, stranger, randomUUID()]) {
      expect(await person(leaderUser, memberId, true, id)).toMatchObject({
        ok: false,
        error: 'member_not_found',
      })
    }
    expect(await kinds(id)).toEqual(before)
  })

  let sharedFact: string
  let hiddenFact: string
  let statement: string

  it('adds facts and statements, shares one of each before the teacher is added, and a repeat adds one (AC-7)', async () => {
    const id = await caseId()
    sharedFact = randomUUID()
    expect(
      await entry(
        leaderUser,
        {
          id: sharedFact,
          key: 'facts',
          content: { text: 'Skjedde i rundkjøringen' },
          share: true,
        },
        id,
      ),
    ).toMatchObject({ ok: true })
    hiddenFact = randomUUID()
    const hidden = {
      id: hiddenFact,
      key: 'facts',
      content: { text: 'Kollega mener noe annet' },
    }
    expect(await entry(leaderUser, hidden, id)).toMatchObject({ ok: true })
    // The same form id again answers as done and adds nothing.
    expect(await entry(leaderUser, hidden, id)).toMatchObject({ ok: true })
    statement = randomUUID()
    expect(
      await entry(
        leaderUser,
        {
          id: statement,
          key: 'statements',
          content: { text: 'Bremset sent', givenBy: 'student' },
        },
        id,
      ),
    ).toMatchObject({ ok: true })
    expect(
      await share(
        leaderUser,
        { key: 'statements', entryEventId: statement, shared: true },
        id,
      ),
    ).toMatchObject({ ok: true })
    // Sharing what is shared writes nothing.
    expect(
      await share(
        leaderUser,
        { key: 'statements', entryEventId: statement, shared: true },
        id,
      ),
    ).toMatchObject({ ok: true })
    expect(
      await entry(
        leaderUser,
        { key: 'statements', content: { text: 'Uten kilde' } },
        id,
      ),
    ).toMatchObject({ ok: false, error: 'invalid_content' })
    expect((await kinds(id)).slice(-5)).toEqual([
      'entry_added',
      'entry_shared',
      'entry_added',
      'entry_added',
      'entry_shared',
    ])
    const asLeader = await page(leaderUser)
    const facts = asLeader?.entrySections.find((s) => s.key === 'facts')
    expect(facts?.entries.map((e) => [e.id, e.shared])).toEqual([
      [sharedFact, true],
      [hiddenFact, false],
    ])
    const statements = asLeader?.entrySections.find(
      (s) => s.key === 'statements',
    )
    expect(statements?.entries).toMatchObject([
      { id: statement, text: 'Bremset sent', givenBy: 'student', shared: true },
    ])
  })

  it('refuses a share of an entry from another section, and a correction of another section’s entry (AC-7)', async () => {
    const id = await caseId()
    expect(
      await share(
        leaderUser,
        { key: 'statements', entryEventId: sharedFact, shared: false },
        id,
      ),
    ).toMatchObject({ ok: false, error: 'invalid_share' })
    expect(
      await entry(
        leaderUser,
        {
          key: 'statements',
          content: { text: 'Rettet', givenBy: 'student' },
          correctsEventId: sharedFact,
        },
        id,
      ),
    ).toMatchObject({ ok: false, error: 'invalid_correction' })
  })

  it('saves parties, the assessment and the conclusion, and refuses a party from another school (AC-8 to AC-10)', async () => {
    const id = await caseId()
    expect(
      await document(
        leaderUser,
        'parties',
        { parties: [{ role: 'other_teacher', memberId: stranger }] },
        id,
      ),
    ).toMatchObject({ ok: false, error: 'member_not_found' })
    expect(
      await document(
        leaderUser,
        'parties',
        { parties: [{ role: 'student', memberId: colleague }] },
        id,
      ),
    ).toMatchObject({ ok: false, error: 'invalid_content' })
    const parties = {
      parties: [
        { role: 'affected_teacher', memberId: colleague },
        { role: 'other_teacher', memberId: anonymised },
        { role: 'office', memberId: former },
        { role: 'student', label: 'E-4821' },
      ],
    }
    expect(await document(leaderUser, 'parties', parties, id)).toMatchObject({
      ok: true,
    })
    expect(
      await document(
        leaderUser,
        'assessment',
        {
          text: 'Bremset for sent',
          finding: 'deviation',
          immediateAction: true,
        },
        id,
      ),
    ).toMatchObject({ ok: true })
    expect(
      await document(
        leaderUser,
        'conclusion',
        { text: 'Bekreftet', outcome: 'confirmed' },
        id,
      ),
    ).toMatchObject({ ok: true })
    const asLeader = await page(leaderUser)
    expect(asLeader?.parties).toMatchObject({ version: 1, content: parties })
    expect(asLeader?.assessment?.content).toEqual({
      text: 'Bremset for sent',
      finding: 'deviation',
      immediateAction: true,
    })
    expect(asLeader?.conclusion?.content?.outcome).toBe('confirmed')
    // An anonymised party has no name ("Navn fjernet" on the page); the others do.
    expect(asLeader?.names[colleague]).toBe('Test Testesen')
    expect(asLeader?.names[anonymised]).toBeUndefined()
    // A party is never a person on the case.
    expect(asLeader?.people.map((p) => p.role)).toEqual(['reporter'])
    expect(await page(colleagueUser)).toBeUndefined()
  })

  it('adds the suggested teacher, who then sees the spine and the shared entries only (AC-5, AC-15)', async () => {
    const id = await caseId()
    expect(await person(leaderUser, colleague, true, id)).toMatchObject({
      ok: true,
    })
    expect((await kinds(id)).at(-1)).toBe('person_added')
    const asLeader = await page(leaderUser)
    expect(asLeader?.suggestedAffected).toBeUndefined()
    expect(asLeader?.people).toContainEqual({
      memberId: colleague,
      role: 'affected',
    })

    const asAffected = await page(colleagueUser)
    if (!asAffected) throw new Error('the affected teacher sees the case')
    expect(asAffected.title).toBe('Nesten kollisjon')
    expect(asAffected.description).toBeUndefined()
    expect(asAffected.parties).toBeUndefined()
    expect(asAffected.assessment).toBeUndefined()
    expect(asAffected.conclusion).toBeUndefined()
    expect(asAffected.suggestedAffected).toBeUndefined()
    expect(asAffected.people).toEqual([
      { memberId: colleague, role: 'affected' },
    ])
    expect(
      asAffected.entrySections.map((s) => [
        s.key,
        s.readsAll,
        s.canAdd,
        s.canShare,
        s.entries.map((e) => e.id),
      ]),
    ).toEqual([
      ['facts', false, false, false, [sharedFact]],
      ['statements', false, false, false, [statement]],
    ])
    // No share state, and nothing of the hidden entry, the parties or the description anywhere.
    expect(asAffected.entrySections[0]?.entries[0]?.shared).toBeUndefined()
    const all = JSON.stringify(asAffected)
    expect(all).not.toContain('Kollega mener noe annet')
    expect(all).not.toContain('E-4821')
    expect(all).not.toContain('Bremset for sent')
    expect(asAffected.events.map((e) => e.kind)).not.toContain('section_saved')
    // They write nothing in these sections.
    expect(
      await entry(colleagueUser, { key: 'facts', content: { text: 'X' } }, id),
    ).toMatchObject({ ok: false, error: 'forbidden' })
    expect(
      await share(
        colleagueUser,
        { key: 'facts', entryEventId: hiddenFact, shared: true },
        id,
      ),
    ).toMatchObject({ ok: false, error: 'forbidden' })
  })

  it('stops showing an entry once unshared, and removes the affected teacher (AC-5, AC-7)', async () => {
    const id = await caseId()
    expect(
      await share(
        leaderUser,
        { key: 'facts', entryEventId: sharedFact, shared: false },
        id,
      ),
    ).toMatchObject({ ok: true })
    const asAffected = await page(colleagueUser)
    expect(
      asAffected?.entrySections.find((s) => s.key === 'facts')?.entries,
    ).toEqual([])
    expect(await person(leaderUser, colleague, false, id)).toMatchObject({
      ok: true,
    })
    expect((await kinds(id)).slice(-2)).toEqual([
      'entry_unshared',
      'person_removed',
    ])
    expect(await page(colleagueUser)).toBeUndefined()
    // Removing someone who is no longer affected is refused.
    expect(await person(leaderUser, colleague, false, id)).toMatchObject({
      ok: false,
      error: 'person_not_found',
    })
  })

  it('lets the reporter be added as affected too, and still shows them the description (AC-5)', async () => {
    const id = await caseId()
    const reporter = (await page(leaderUser))?.people.find(
      (p) => p.role === 'reporter',
    )?.memberId
    if (!reporter) throw new Error('the case has its reporter')
    expect(await person(leaderUser, reporter, true, id)).toMatchObject({
      ok: true,
    })
    const asReporter = await page(reporterUser)
    expect(asReporter?.description).toBeDefined()
    expect(asReporter?.people.map((p) => p.role).sort()).toEqual([
      'affected',
      'reporter',
    ])
    expect(
      asReporter?.entrySections.find((s) => s.key === 'statements')?.entries,
    ).toMatchObject([{ id: statement }])
  })
})
