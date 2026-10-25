import { type MemberActor, timelineActor } from '@gront-lys/core/access'
import {
  addEntry,
  addMeetingDecision,
  addNote,
  type CaseChange,
  type CaseContext,
  type CaseError,
  type CaseState,
  changeAudience,
  changeFields,
  confirmMinutesRead,
  deviationReport,
  followUpCreate,
  hospiteringCreate,
  meetingCreate,
  meetingDecisionsSection,
  meetingSaveMinutes,
  minutesSection,
  moveWithNote,
  saveDeviationDocument,
  saveHospiteringDocument,
  saveTeaDocument,
  shareEntry,
  startTeaCorrection,
  teaDeviationCreate,
} from '@gront-lys/core/cases'
import { addDays, osloDay } from '@gront-lys/core/oslo'
import { ok, type Result } from '@gront-lys/core/result'
import { and, eq, isNull } from 'drizzle-orm'
import type pg from 'pg'
import {
  linkedDecisionIds,
  loadSectionEntries,
  loadStepFacts,
} from '../case-entries.ts'
import {
  areaOf,
  type CaseActionInput,
  createCaseRecord,
  findCaseEvent,
  updateCase,
} from '../cases.ts'
import type { Db } from '../client.ts'
import { activeLeaderId, memberStatus, memberStatuses } from '../people.ts'
import {
  addPlanExecutionRecord,
  addPlanLineRecord,
  changePlanLineRecord,
  closePlanRecord,
  countHospiteringRecord,
  createPlanRecord,
} from '../plans.ts'
import { annualPlan, planLine } from '../schema/index.ts'
import {
  accessActor,
  type SchoolScope,
  type Tx,
  withSchool,
} from '../tenancy.ts'
import {
  at,
  type DemoCalendar,
  type DemoDay,
  demoCalendar,
  resolveDay,
  weekendShift,
} from './demo-calendar.ts'
import {
  type DemoAvvik,
  type DemoHosp,
  type DemoMeeting,
  type DemoPlanLine,
  type DemoPlanYear,
  type DemoTea,
  type DemoTiltak,
  type DemoWhen,
  matsEmployment,
  storyAvvik,
  storyHospiteringer,
  storyJonasLines,
  storyLeader,
  storyMeetings,
  storyPlans,
  storySchool,
  storySubstitute,
  storyTea,
  storyTiltak,
} from './demo-story.ts'

// Spec 0039: the lived in demo year at Trafikkskole Nord, written step by step through the app's
// own core flows and db functions, each step as its person with its own `now`. A story item
// already there is skipped whole, so a second run writes nothing. Returns the items added.

type Person = {
  readonly memberId: string
  readonly userId: string | undefined
}

type Story = {
  readonly db: Db
  readonly owner: Owner
  readonly cal: DemoCalendar
  readonly now: Date
  // Every moment is before this: the earlier of `now` and the database clock when the story
  // starts, less a second, so a restamped row never reads as written by a later step.
  readonly latest: number
  readonly people: ReadonlyMap<string, Person>
  readonly caseId: (key: string) => string
  // Each app transaction's moment and the database clock just after it commits (see `restamp`).
  readonly marks: { readonly until: Date; readonly moment: Date }[]
}

type Owner = pg.PoolClient | pg.Client

// One story item's clock (AC-3): each step at its own day and time, never after the seed's `now`
// and never before the step before it, so the timeline keeps the story's order.
class Moments {
  private last = 0
  // Set by the item's first step: its weekend move, kept for the steps after (AC-2).
  private shift: number | undefined
  constructor(private readonly story: Story) {}

  // The step's moment, or none when its day is after today: then the item stops there.
  of(when: DemoWhen): Date | undefined {
    if (this.shift === undefined) {
      this.shift = weekendShift(when.day, this.story.cal)
    }
    const day = resolveDay(when.day, this.story.cal, this.shift)
    if (day > this.story.cal.today) return undefined
    const wanted = at(day, when.time).getTime()
    const latest = this.story.latest
    const moment = Math.min(
      Math.max(Math.min(wanted, latest - 60_000), this.last + 60_000),
      latest,
    )
    this.last = moment
    return new Date(moment)
  }

  // A clock for an item made from this one (a tiltak or a meeting from a case): it starts where
  // this one is, and its later steps do not hold back the case's own.
  fork(): Moments {
    const child = new Moments(this.story)
    child.last = this.last
    child.shift = this.shift
    return child
  }
}

function dayOf(story: Story, day: DemoDay): string {
  return resolveDay(day, story.cal)
}

function person(story: Story, who: string): Person {
  const found = story.people.get(who)
  if (!found) throw new Error(`demo story names an unknown person ${who}`)
  return found
}

function userOf(story: Story, who: string): string {
  const found = person(story, who).userId
  if (!found) throw new Error(`demo story acts as ${who}, who has no login`)
  return found
}

function unwrap<T>(
  result: Result<Result<T, unknown>, unknown>,
  key: string,
): T {
  if (!result.ok) throw new Error(`demo story ${key}: ${String(result.error)}`)
  if (!result.value.ok) {
    const error = result.value.error
    throw new Error(
      `demo story ${key}: ${typeof error === 'string' ? error : JSON.stringify(error)}`,
    )
  }
  return result.value.value
}

// Runs `fn` as `who` in the demo school, under RLS, as the app would, at `moment`.
async function as<T>(
  story: Story,
  who: string,
  moment: Date,
  fn: (tx: Tx, actor: MemberActor, scope: SchoolScope) => Promise<T>,
): Promise<Result<T, unknown>> {
  const result = (await withSchool(
    story.db,
    { userId: userOf(story, who), slug: storySchool },
    (tx, scope) => fn(tx, accessActor(scope), scope),
  )) as Result<T, unknown>
  const { rows } = await story.owner.query<{ until: Date }>(
    'select clock_timestamp() as until',
  )
  const until = rows[0]?.until
  if (until) story.marks.push({ until, moment })
  return result
}

// One `updateCase` on a story case, as `who` at `now`.
async function update(
  story: Story,
  input: {
    readonly key: string
    readonly caseId: string
    readonly who: string
    readonly now: Date
    readonly action: CaseActionInput
    readonly act: (
      tx: Tx,
      ctx: CaseContext,
    ) => (state: CaseState) => Promise<Result<CaseChange, CaseError | 'stale'>>
  },
): Promise<void> {
  const result = await as(story, input.who, input.now, (tx, actor) =>
    updateCase(tx, {
      caseId: input.caseId,
      actor,
      action: input.action,
      act: input.act(tx, { now: input.now, actor: timelineActor(actor) }),
    }),
  )
  unwrap(result, input.key)
}

const moveTo =
  (to: string, extra?: { note?: string; reason?: string }) =>
  (tx: Tx, ctx: CaseContext) =>
  async (state: CaseState) =>
    moveWithNote(
      state,
      {
        target: { kind: 'step', to },
        expectedVersion: state.case.version,
        reason: extra?.reason,
        note:
          extra?.note === undefined
            ? undefined
            : { id: crypto.randomUUID(), text: extra.note },
        facts: await loadStepFacts(tx, state),
      },
      ctx,
    )

// The day "<dato>" stands for in a reason, as the UI writes a date.
function norwegianDate(day: string): string {
  const [y, m, d] = day.split('-')
  return `${d}.${m}.${y}`
}

// A tiltak (spec 0019) as "Nytt tiltak" or "Opprett tiltak" makes it, from a case or a meeting
// decision, then closed by its owner with a note when it is done.
async function writeTiltak(
  story: Story,
  tiltak: DemoTiltak,
  from?: { readonly caseId: string; readonly eventId?: string },
  clock = new Moments(story),
): Promise<boolean> {
  const now = clock.of(tiltak.at)
  if (!now) return false
  const id = story.caseId(tiltak.key)
  const owner = person(story, tiltak.owner)
  const created = await as(story, storyLeader, now, async (tx, actor) => {
    const ownerStatus = await memberStatus(tx, { memberId: owner.memberId })
    return createCaseRecord(tx, {
      id,
      type: 'follow_up',
      actor,
      source: from ? { caseId: from.caseId } : undefined,
      build: async (source) =>
        followUpCreate(
          {
            id,
            title: tiltak.title,
            reporterMemberId: actor.memberId,
            ownerMemberId: owner.memberId,
            owner: ownerStatus ? { status: ownerStatus.status } : undefined,
            dueOn:
              'dueInDays' in tiltak
                ? addDays(osloDay(now), tiltak.dueInDays)
                : dayOf(story, tiltak.dueOn),
            category: tiltak.category,
            text: tiltak.text,
            sourceCaseId: from?.caseId,
            sourceEventId: from?.eventId,
            sourceDecisions:
              from?.eventId !== undefined && source
                ? {
                    entries: await loadSectionEntries(
                      tx,
                      source.case.id,
                      meetingDecisionsSection,
                    ),
                    links: await linkedDecisionIds(tx, source.case.id),
                  }
                : undefined,
          },
          { now, actor: timelineActor(actor) },
        ),
    })
  })
  if (unwrap(created, tiltak.key).replayed) return false
  const done = tiltak.done
  const doneAt = done && clock.fork().of(done.at)
  if (done && doneAt) {
    await update(story, {
      key: tiltak.key,
      caseId: id,
      who: tiltak.owner,
      now: doneAt,
      action: { key: 'changeStep' },
      act: moveTo('closed', { note: done.note }),
    })
  }
  return true
}

// A meeting (spec 0020) as "Nytt møte" or "Ta opp i møte" makes it; when held, the decisions and
// their tiltak, then "Lagre referat og lukk", then each participant's receipt.
async function writeMeeting(
  story: Story,
  meeting: DemoMeeting,
  from?: string,
  parent = new Moments(story),
): Promise<number> {
  const now = parent.of(meeting.created)
  if (!now) return 0
  const clock = parent.fork()
  const id = story.caseId(meeting.key)
  const participantIds = meeting.participants.map(
    (p) => person(story, p).memberId,
  )
  const created = await as(story, storyLeader, now, async (tx, actor) => {
    const participants = await memberStatuses(tx, participantIds)
    return createCaseRecord(tx, {
      id,
      type: 'meeting',
      actor,
      source: from ? { caseId: from } : undefined,
      build: (source) =>
        meetingCreate(
          {
            id,
            title: meeting.title,
            organiserMemberId: actor.memberId,
            organiser: { role: actor.role, deputyAreas: actor.deputyAreas },
            category: meeting.category,
            dueOn: dayOf(story, meeting.date),
            plan: {
              startsAt: meeting.startsAt,
              durationMinutes: meeting.durationMinutes,
              place: meeting.place,
              purpose: meeting.purpose,
            },
            participantMemberIds: participantIds,
            participants,
            agenda: meeting.agenda.map((text, i) => ({
              id: story.caseId(`${meeting.key}:agenda:${i}`),
              text,
            })),
            source: source
              ? { caseId: source.case.id, audience: source.case.audience }
              : undefined,
          },
          { now, actor: timelineActor(actor) },
        ),
    })
  })
  if (unwrap(created, meeting.key).replayed) return 0
  let added = 1
  const held = meeting.held
  const heldAt = held && clock.of(held.at)
  if (!held || !heldAt) return added
  await update(story, {
    key: meeting.key,
    caseId: id,
    who: storyLeader,
    now: heldAt,
    action: { key: 'changeStep' },
    act: moveTo('held'),
  })
  for (const decision of held.decisions) {
    const eventId = story.caseId(`${meeting.key}:decision:${decision.key}`)
    await update(story, {
      key: meeting.key,
      caseId: id,
      who: storyLeader,
      now: heldAt,
      action: { key: 'addEntry', section: meetingDecisionsSection },
      act: (tx, ctx) => async (state) =>
        addMeetingDecision(
          state,
          {
            id: eventId,
            content: {
              text: decision.text,
              needsFollowUp: decision.tiltak !== undefined,
            },
            byLeader: true,
            entries: await loadSectionEntries(
              tx,
              state.case.id,
              meetingDecisionsSection,
            ),
          },
          ctx,
        ),
    })
    if (decision.tiltak) {
      if (await writeTiltak(story, decision.tiltak, { caseId: id, eventId })) {
        added += 1
      }
    }
  }
  const closeAt = clock.of(held.at)
  if (!closeAt) return added
  await update(story, {
    key: meeting.key,
    caseId: id,
    who: storyLeader,
    now: closeAt,
    action: { key: 'saveSection', section: minutesSection },
    act: (tx, ctx) => async (state) => {
      const facts = (await loadStepFacts(tx, state)) ?? {
        entries: [],
        links: [],
      }
      const saved = meetingSaveMinutes(
        state,
        {
          content: {
            summary: held.summary,
            ...(held.mainPoints ? { mainPoints: held.mainPoints } : {}),
            ...(held.conclusion ? { conclusion: held.conclusion } : {}),
          },
          expectedVersion: state.case.version,
          close: true,
        },
        facts,
        ctx,
      )
      if (!saved.ok) return saved
      if (saved.value.openDecisions.length > 0) {
        throw new Error(`demo meeting ${meeting.key} has open decisions`)
      }
      return { ok: true as const, value: saved.value.change }
    },
  })
  for (const receipt of held.receipts) {
    const readAt = clock.of(receipt.at)
    if (!readAt) break
    await update(story, {
      key: meeting.key,
      caseId: id,
      who: receipt.person,
      now: readAt,
      action: { key: 'confirmMinutes' },
      act: (tx, ctx) => async (state) =>
        confirmMinutesRead(
          state,
          {
            id: story.caseId(`${meeting.key}:read:${receipt.person}`),
            sectionVersion: 1,
            receipts: (
              await loadSectionEntries(tx, state.case.id, minutesSection)
            ).filter((e) => e.kind === 'minutes_read'),
          },
          ctx,
        ),
    })
  }
  return added
}

// A deviation (spec 0018) as its reporter makes it on Meld avvik, then worked by the faglig leder
// step by step. Returns the cases added, its tiltak and meetings included.
async function writeAvvik(story: Story, avvik: DemoAvvik): Promise<number> {
  const clock = new Moments(story)
  const now = clock.of(avvik.reported)
  if (!now) return 0
  const id = story.caseId(avvik.key)
  const reportDay = osloDay(now)
  const suggested =
    avvik.suggestedAffected === undefined
      ? undefined
      : person(story, avvik.suggestedAffected).memberId
  const created = await as(story, avvik.reporter, now, async (tx, actor) => {
    const leaderId = await activeLeaderId(tx)
    const suggestedStatus = suggested
      ? await memberStatus(tx, { memberId: suggested })
      : undefined
    return createCaseRecord(tx, {
      id,
      type: 'deviation',
      actor,
      build: () =>
        deviationReport(
          {
            id,
            title: avvik.title,
            text: avvik.text,
            reporterMemberId: actor.memberId,
            activeLeaderId: leaderId,
            severity: avvik.severity,
            classCode: avvik.classCode,
            category: avvik.category,
            occurredOn:
              avvik.occurredDaysBefore === undefined
                ? undefined
                : addDays(reportDay, -avvik.occurredDaysBefore),
            foundBy: avvik.foundBy,
            vehicle: avvik.vehicle,
            suggestedAffectedMemberId: suggested,
            suggested: suggestedStatus,
          },
          { now, actor: timelineActor(actor) },
        ),
    })
  })
  if (unwrap(created, avvik.key).replayed) return 0
  let added = 1
  for (const [i, step] of avvik.steps.entries()) {
    if (step.kind === 'tiltak') {
      if (await writeTiltak(story, step.tiltak, { caseId: id }, clock)) {
        added += 1
      }
      continue
    }
    if (step.kind === 'meeting') {
      added += await writeMeeting(story, step.meeting, id, clock)
      continue
    }
    const stepNow = clock.of(step.at)
    if (!stepNow) break
    const run = (
      action: CaseActionInput,
      act: (
        tx: Tx,
        ctx: CaseContext,
      ) => (state: CaseState) => Promise<Result<CaseChange, CaseError>>,
    ) =>
      update(story, {
        key: avvik.key,
        caseId: id,
        who: storyLeader,
        now: stepNow,
        action,
        act,
      })
    const save = (key: string, content: unknown) =>
      run({ key: 'saveSection', section: key }, (tx, ctx) => async (state) => {
        const memberIds =
          key === 'parties' &&
          typeof content === 'object' &&
          content !== null &&
          'parties' in content
            ? (content.parties as { memberId?: string }[]).flatMap((p) =>
                p.memberId ? [p.memberId] : [],
              )
            : []
        return saveDeviationDocument(
          state,
          {
            key,
            content,
            partyMembers:
              key === 'parties'
                ? await memberStatuses(tx, memberIds)
                : undefined,
          },
          ctx,
        )
      })
    switch (step.kind) {
      case 'move':
        await run(
          { key: 'changeStep' },
          moveTo(step.to, { note: step.note, reason: step.reason }),
        )
        break
      case 'due':
        await run(
          { key: 'changeFields', fields: ['due'] },
          (_tx, ctx) => async (state) =>
            changeFields(
              state,
              {
                expectedVersion: state.case.version,
                dueOn: addDays(osloDay(stepNow), step.inDays),
              },
              ctx,
            ),
        )
        break
      case 'assess':
        await save('assessment', {
          text: step.text,
          finding: step.finding,
          immediateAction: step.immediateAction,
        })
        break
      case 'parties':
        await save('parties', {
          parties: step.parties.map((p) =>
            'person' in p
              ? { role: p.role, memberId: person(story, p.person).memberId }
              : { role: p.role, label: p.label },
          ),
        })
        break
      case 'conclude':
        await save('conclusion', { text: step.text, outcome: step.outcome })
        break
      case 'statement':
        await run(
          { key: 'addEntry', section: 'statements' },
          (_tx, ctx) => async (state) =>
            addEntry(
              state,
              {
                id: story.caseId(`${avvik.key}:statement:${i}`),
                key: 'statements',
                content: { text: step.text, givenBy: step.givenBy },
              },
              ctx,
            ),
        )
        break
      case 'note':
        await run(
          { key: 'addNote' },
          (_tx, ctx) => async (state) =>
            addNote(
              state,
              { id: story.caseId(`${avvik.key}:note:${i}`), text: step.text },
              ctx,
            ),
        )
        break
      case 'restrict':
        await run(
          { key: 'changeAudience', toAudience: 'restricted' },
          (_tx, ctx) => async (state) =>
            changeAudience(
              state,
              { expectedVersion: state.case.version, audience: 'restricted' },
              ctx,
            ),
        )
        break
    }
  }
  return added
}

// A TEA error (spec 0021, spec 0035) on Meld TEA-avvik, then the short path: "Start retting"
// names the corrector, who fixes it in TSK and sends it to the faglig leder, who adds the cause
// when asked, closes it and shares the final report with the reporter.
async function writeTea(story: Story, tea: DemoTea): Promise<boolean> {
  const clock = new Moments(story)
  const now = clock.of(tea.reported)
  if (!now) return false
  const id = story.caseId(tea.key)
  const trainingOn = dayOf(story, tea.training)
  const [year, month, day] = trainingOn.split('-')
  const teacherId = tea.teacher && person(story, tea.teacher).memberId
  const created = await as(story, tea.reporter, now, async (tx, actor) => {
    const leaderId = await activeLeaderId(tx)
    const teacher = teacherId
      ? await memberStatus(tx, { memberId: teacherId })
      : undefined
    return createCaseRecord(tx, {
      id,
      type: 'tea_deviation',
      actor,
      build: () =>
        teaDeviationCreate(
          {
            id,
            title: `${tea.errorWords}, ${tea.classCode}, ${day}.${month}.${year}`,
            reporterMemberId: actor.memberId,
            activeLeaderId: leaderId,
            classCode: tea.classCode,
            category: tea.category,
            teacher,
            report: {
              studentReference: tea.studentReference,
              trainingOn,
              ...(teacherId ? { teacherMemberId: teacherId } : {}),
              ...(tea.course ? { course: tea.course } : {}),
              foundOn: osloDay(now),
              foundWhere: tea.foundWhere,
              ...(tea.tskReported
                ? { tskReportedOn: dayOf(story, tea.tskReported) }
                : {}),
              registrationType: 'ordinary',
              text: tea.text,
            },
          },
          { now, actor: timelineActor(actor) },
        ),
    })
  })
  if (unwrap(created, tea.key).replayed) return false
  const step = (
    who: string,
    when: Date,
    action: CaseActionInput,
    act: (
      tx: Tx,
      ctx: CaseContext,
    ) => (state: CaseState) => Promise<Result<CaseChange, CaseError>>,
  ) => update(story, { key: tea.key, caseId: id, who, now: when, action, act })
  const start = tea.start
  const startAt = start && clock.of(start.at)
  if (!start || !startAt) return true
  const corrector = person(story, start.corrector).memberId
  await step(
    storyLeader,
    startAt,
    { key: 'changeStep' },
    (tx, ctx) => async (state) =>
      startTeaCorrection(
        state,
        {
          expectedVersion: state.case.version,
          correctorMemberId: corrector,
          corrector: await memberStatus(tx, { memberId: corrector }),
          facts: await loadStepFacts(tx, state),
        },
        ctx,
      ),
  )
  const fix = tea.correction
  const fixAt = fix && clock.of(fix.at)
  if (!fix || !fixAt) return true
  await step(
    start.corrector,
    fixAt,
    { key: 'saveSection', section: 'correction' },
    (_tx, ctx) => async (state) =>
      saveTeaDocument(
        state,
        {
          key: 'correction',
          content: {
            action: fix.action,
            registeredOn: dayOf(story, fix.registered),
            registeredByMemberId: corrector,
            studentRecordUpdated: true,
          },
        },
        ctx,
      ),
  )
  await step(start.corrector, fixAt, { key: 'changeStep' }, moveTo('verifying'))
  const cause = tea.investigation
  const causeAt = cause && clock.of(cause.at)
  if (cause && causeAt) {
    await step(
      storyLeader,
      causeAt,
      { key: 'saveSection', section: 'investigation' },
      (_tx, ctx) => async (state) =>
        saveTeaDocument(
          state,
          {
            key: 'investigation',
            content: { cause: cause.cause, text: cause.text },
          },
          ctx,
        ),
    )
  }
  const closeAt = tea.close && clock.of(tea.close)
  if (!closeAt) return true
  await step(storyLeader, closeAt, { key: 'changeStep' }, moveTo('closed'))
  const final = tea.finalReport
  const finalAt = final && clock.of(final.at)
  if (!final || !finalAt) return true
  const entryId = story.caseId(`${tea.key}:final-report`)
  await step(
    storyLeader,
    finalAt,
    { key: 'addEntry', section: 'final_report' },
    (_tx, ctx) => async (state) =>
      addEntry(
        state,
        { id: entryId, key: 'final_report', content: { text: final.text } },
        ctx,
      ),
  )
  await step(
    storyLeader,
    finalAt,
    { key: 'shareEntry', section: 'final_report' },
    (tx, ctx) => async (state) =>
      shareEntry(
        state,
        {
          key: 'final_report',
          entry: await findCaseEvent(tx, { caseId: id, eventId: entryId }),
          shared: true,
          isShared: false,
        },
        ctx,
      ),
  )
  return true
}

// The faglig leder's own hospitering (spec 0026), Kristian along in an MC class, then counted on
// its plan line (spec 0025, AC-9) when the line is in a plan the story wrote.
async function writeHospitering(
  story: Story,
  hosp: DemoHosp,
  lines: ReadonlyMap<string, string>,
): Promise<boolean> {
  const clock = new Moments(story)
  const now = clock.of(hosp.created)
  if (!now) return false
  const id = story.caseId(hosp.key)
  const observed = person(story, hosp.observed).memberId
  const co = hosp.coObserver && person(story, hosp.coObserver).memberId
  const created = await as(story, storyLeader, now, async (tx, actor) => {
    const observers = [actor.memberId, ...(co ? [co] : [])]
    const members = await memberStatuses(tx, [observed, ...observers])
    const area = unwrapArea(await areaOf(tx, hosp.classCode), hosp.key)
    return createCaseRecord(tx, {
      id,
      type: 'hospitering',
      actor,
      build: () =>
        hospiteringCreate(
          {
            id,
            title: hosp.title,
            category: 'leader',
            observedMemberId: observed,
            observerMemberIds: observers,
            activeLeaderId: actor.memberId,
            members,
            creatorMemberId: actor.memberId,
            creator: { role: actor.role, deputyAreas: actor.deputyAreas },
            audience: 'standard',
            dueOn: dayOf(story, hosp.date),
            classCode: hosp.classCode,
            classArea: area,
            plan: {
              startsAt: hosp.startsAt,
              arena: hosp.arena,
              purpose: hosp.purpose,
              origin: 'planned',
            },
          },
          { now, actor: timelineActor(actor) },
        ),
    })
  })
  if (unwrap(created, hosp.key).replayed) return false
  const step = (
    who: string,
    when: Date,
    action: CaseActionInput,
    act: (
      tx: Tx,
      ctx: CaseContext,
    ) => (state: CaseState) => Promise<Result<CaseChange, CaseError>>,
  ) => update(story, { key: hosp.key, caseId: id, who, now: when, action, act })
  const write = (
    who: string,
    when: Date,
    key: string,
    content: Record<string, unknown>,
  ) =>
    step(
      who,
      when,
      { key: 'saveSection', section: key },
      (_tx, ctx) => async (state) =>
        saveHospiteringDocument(state, { key, content }, ctx),
    )
  const observation = hosp.observation
  const seenAt = observation && clock.of(observation.at)
  if (!observation || !seenAt) return true
  await step(storyLeader, seenAt, { key: 'changeStep' }, moveTo('observed'))
  await write(storyLeader, seenAt, 'observation', { text: observation.text })
  const reflection = hosp.reflection
  const reflectedAt = reflection && clock.of(reflection.at)
  if (!reflection || !reflectedAt) return true
  await write(hosp.observed, reflectedAt, 'reflection', {
    text: reflection.text,
  })
  const joint = hosp.joint
  const jointAt = joint && clock.of(joint.at)
  if (!joint || !jointAt) return true
  await write(storyLeader, jointAt, 'joint_closing', {
    text: joint.text,
    ...(joint.nextSteps ? { nextSteps: joint.nextSteps } : {}),
  })
  const closeAt = hosp.close && clock.of(hosp.close)
  if (!closeAt) return true
  await step(storyLeader, closeAt, { key: 'changeStep' }, moveTo('closed'))
  const count = hosp.count
  const lineId = count && lines.get(count.line)
  const countAt = count && lineId && clock.of(count.at)
  if (!count || !lineId || !countAt) return true
  const counted = await as(
    story,
    storyLeader,
    countAt,
    async (tx, actor, scope) =>
      countHospiteringRecord(tx, {
        form: {
          id: story.caseId(`${hosp.key}:count`),
          lineId,
          caseId: id,
          note: count.note,
        },
        schoolId: scope.schoolId,
        actor,
        now: countAt,
      }),
  )
  unwrap(counted, hosp.key)
  return true
}

function unwrapArea<T>(result: Result<T, unknown>, key: string): T {
  if (!result.ok) throw new Error(`demo story ${key}: ${String(result.error)}`)
  return result.value
}

// One year's plan (spec 0025): made, each line added on its day (a later one with its reason),
// changed, carried out; a line whose day is after today is left as planned. Returns the line ids
// by key for the hospitering counts, none when the plan was there already or is not yet made.
async function writePlanYear(
  story: Story,
  plan: DemoPlanYear,
): Promise<Map<string, string> | undefined> {
  const year = plan.year === 'last' ? story.cal.lastYear : story.cal.year
  const clock = new Moments(story)
  const madeAt = clock.of(plan.made)
  if (!madeAt) return undefined
  const planId = story.caseId(`${plan.key}:${year}`)
  const jonasYear = Number(story.cal.jonasStart.slice(0, 4))
  const jonasMonth = Number(story.cal.jonasStart.slice(5, 7))
  const lines: DemoPlanLine[] = [
    ...plan.lines.filter(
      (l) => l.only !== 'season' || story.cal.seasonYear === year,
    ),
    ...(jonasYear === year
      ? storyJonasLines.map((l) => ({
          ...l,
          fromMonth: Math.min(12, jonasMonth + l.fromMonth),
        }))
      : []),
  ]
  // Every step of the plan in story order, so its history reads as the year went.
  type PlanStep =
    | { readonly at: Date; readonly kind: 'add'; readonly line: DemoPlanLine }
    | {
        readonly at: Date
        readonly kind: 'change'
        readonly line: DemoPlanLine
      }
    | {
        readonly at: Date
        readonly kind: 'done'
        readonly line: DemoPlanLine
        readonly index: number
      }
  const steps: PlanStep[] = []
  const momentOf = (when: DemoWhen) => {
    const day = resolveDay(when.day, story.cal)
    if (day > story.cal.today) return undefined
    const moment = at(day, when.time)
    return moment > story.now ? undefined : moment
  }
  for (const line of lines) {
    const addedAt = line.added ? momentOf(line.added.at) : madeAt
    if (!addedAt) continue
    steps.push({ at: addedAt, kind: 'add', line })
    const changedAt = line.change && momentOf(line.change.at)
    if (changedAt) steps.push({ at: changedAt, kind: 'change', line })
    for (const [index, done] of (line.executions ?? []).entries()) {
      const doneAt = momentOf(done.at)
      if (doneAt) steps.push({ at: doneAt, kind: 'done', line, index })
    }
  }
  steps.sort((a, b) => a.at.getTime() - b.at.getTime())
  const lineIds = new Map<string, string>()
  const lineId = (key: string) => story.caseId(`${plan.key}:${year}:${key}`)
  const written = await as(
    story,
    storyLeader,
    madeAt,
    async (tx, actor, scope) => {
      const [earlier] = await tx
        .select({ id: annualPlan.id })
        .from(annualPlan)
        .where(eq(annualPlan.id, planId))
      if (earlier) return false
      const made = await createPlanRecord(tx, {
        schoolId: scope.schoolId,
        actor,
        now: madeAt,
        form: {
          id: planId,
          year,
          lockOn: `${year}-01-15`,
          method: plan.method,
        },
      })
      if (!made.ok && made.error === 'plan_exists') return false
      if (!made.ok) throw new Error(`demo plan ${plan.key}: ${made.error}`)
      for (const s of steps) {
        const line = s.line
        const id = lineId(line.key)
        if (s.kind === 'add') {
          const reason = line.added?.reason.replace(
            '<dato>',
            norwegianDate(story.cal.jonasStart),
          )
          const added = await addPlanLineRecord(tx, {
            schoolId: scope.schoolId,
            actor,
            now: s.at,
            form: {
              id,
              planId,
              memberId: person(story, line.teacher).memberId,
              kind: line.kind,
              classCode: line.classCode,
              topic: line.topic,
              when: line.when,
              fromMonth: line.fromMonth,
              toMonth: line.toMonth,
              purpose: line.purpose,
              comment: undefined,
              reason,
            },
          })
          if (!added.ok) {
            throw new Error(`demo plan line ${line.key}: ${added.error}`)
          }
          lineIds.set(line.key, id)
        } else if (s.kind === 'change') {
          const change = line.change
          if (!change) continue
          const [row] = await tx
            .select({ version: planLine.version })
            .from(planLine)
            .where(eq(planLine.id, id))
          if (!row) throw new Error(`demo plan line ${line.key}: not added`)
          const changed = await changePlanLineRecord(tx, {
            schoolId: scope.schoolId,
            actor,
            now: s.at,
            form: {
              lineId: id,
              expectedVersion: row.version,
              kind: line.kind,
              classCode: line.classCode,
              topic: line.topic,
              when: line.when,
              fromMonth: change.fromMonth,
              toMonth: line.toMonth,
              purpose: line.purpose,
              comment: undefined,
              reason: change.reason,
            },
          })
          if (!changed.ok) {
            throw new Error(`demo plan line ${line.key}: ${changed.error}`)
          }
        } else {
          const done = line.executions?.[s.index]
          if (!done) continue
          const recorded = await addPlanExecutionRecord(tx, {
            schoolId: scope.schoolId,
            actor,
            now: s.at,
            form: {
              id: story.caseId(
                `${plan.key}:${year}:${line.key}:done:${s.index}`,
              ),
              lineId: id,
              doneOn: osloDay(s.at),
              method: done.method,
              note: done.note,
              coPresentMemberId: done.coPresent
                ? person(story, done.coPresent).memberId
                : undefined,
            },
          })
          if (!recorded.ok) {
            throw new Error(`demo plan line ${line.key}: ${recorded.error}`)
          }
        }
      }
      return true
    },
  )
  if (!written.ok)
    throw new Error(`demo story ${plan.key}: ${String(written.error)}`)
  return written.value ? lineIds : undefined
}

// "Avslutt året" on last year's plan (spec 0025, AC-16), after every hospitering is counted:
// each line gets its own gap reason, or a plain one; core keeps only those of lines still open.
async function closePlanYear(story: Story, plan: DemoPlanYear): Promise<void> {
  const closeAt = plan.close && new Moments(story).of(plan.close)
  if (!closeAt) return
  const year = plan.year === 'last' ? story.cal.lastYear : story.cal.year
  const planId = story.caseId(`${plan.key}:${year}`)
  const reasons = new Map(
    [...plan.lines, ...storyJonasLines].flatMap((l) =>
      l.gapReason
        ? [[story.caseId(`${plan.key}:${year}:${l.key}`), l.gapReason] as const]
        : [],
    ),
  )
  const closed = await as(
    story,
    storyLeader,
    closeAt,
    async (tx, actor, scope) => {
      const [current] = await tx
        .select({ version: annualPlan.version, closedAt: annualPlan.closedAt })
        .from(annualPlan)
        .where(eq(annualPlan.id, planId))
      if (!current || current.closedAt) return ok(undefined)
      const lines = await tx
        .select({ id: planLine.id })
        .from(planLine)
        .where(and(eq(planLine.planId, planId), isNull(planLine.removedAt)))
      return closePlanRecord(tx, {
        schoolId: scope.schoolId,
        actor,
        now: closeAt,
        form: {
          planId,
          expectedVersion: current.version,
          gapReasons: lines.map((l) => ({
            lineId: l.id,
            reason:
              reasons.get(l.id) ??
              'Ikke gjennomført før årsslutt. Tas med i neste års plan.',
          })),
        },
      })
    },
  )
  unwrap(closed as Result<Result<unknown, unknown>, unknown>, plan.key)
}

// The people of the story school by email, or by "Given Family" for one without login.
async function storyPeople(client: pg.PoolClient | pg.Client) {
  const { rows } = await client.query<{
    member_id: string
    user_id: string | null
    email: string | null
    name: string
  }>(
    `select m.id as member_id, m.user_id, u.email,
            m.given_name || ' ' || m.family_name as name
       from member m
       join school s on s.id = m.school_id
       left join "user" u on u.id = m.user_id
      where s.slug = $1`,
    [storySchool],
  )
  return new Map(
    rows.map((r) => [
      r.email ?? r.name,
      { memberId: r.member_id, userId: r.user_id ?? undefined },
    ]),
  )
}

export type StoryCounts = {
  readonly cases: number
  readonly plans: number
}

// The whole story, in the order the year went: the plans first (the hospiteringer count on their
// lines), then the cases, then last year's close, then Mats leaves (spec 0039, AC-4). `owner` is
// the owner connection, for the one write the app has no flow for.
export async function writeStory(
  db: Db,
  owner: pg.PoolClient | pg.Client,
  input: { readonly now: Date; readonly caseId: (key: string) => string },
): Promise<StoryCounts> {
  const { rows } = await owner.query<{ start: Date }>(
    'select clock_timestamp() as start',
  )
  const start = rows[0]?.start ?? input.now
  const story: Story = {
    db,
    owner,
    cal: demoCalendar(osloDay(input.now)),
    now: input.now,
    latest: Math.min(input.now.getTime(), start.getTime()) - 1000,
    people: await storyPeople(owner),
    caseId: input.caseId,
    marks: [],
  }
  let plans = 0
  const lines = new Map<string, string>()
  for (const plan of storyPlans) {
    const written = await writePlanYear(story, plan)
    if (!written) continue
    plans += 1
    for (const [key, id] of written) lines.set(key, id)
  }
  let cases = 0
  for (const avvik of storyAvvik) cases += await writeAvvik(story, avvik)
  for (const tea of storyTea) if (await writeTea(story, tea)) cases += 1
  for (const tiltak of storyTiltak) {
    if (await writeTiltak(story, tiltak)) cases += 1
  }
  for (const meeting of storyMeetings) {
    cases += await writeMeeting(story, meeting)
  }
  for (const hosp of storyHospiteringer) {
    if (await writeHospitering(story, hosp, lines)) cases += 1
  }
  for (const plan of storyPlans) await closePlanYear(story, plan)
  await restamp(story, start)
  await owner.query(
    `update teacher_profile tp set employment_status = 'left'
       from member m join school s on s.id = m.school_id
      where tp.member_id = m.id and s.slug = $1
        and m.given_name || ' ' || m.family_name = $2
        and tp.employment_status = 'substitute'`,
    [storySchool, storySubstitute],
  )
  // A leaver without login is deactivated, on his last day (spec 0039, AC-4). Only now: the story
  // names him on plan lines and checks while he still teaches.
  await owner.query(
    `update member m set status = 'deactivated', deactivated_at = $3
       from school s
      where s.id = m.school_id and s.slug = $1
        and m.given_name || ' ' || m.family_name = $2
        and m.status = 'no_login'`,
    [
      storySchool,
      storySubstitute,
      at(resolveDay(matsEmployment.to, story.cal), '16:00'),
    ],
  )
  return { cases, plans }
}

// The case tables stamp `created_at` and `updated_at` with the database clock, not the flow's
// `now` (plans take `now`). So the story moves each transaction's case rows to its moment: the
// rows stamped between the mark before it and its own mark. One owner transaction, with the
// tables' triggers off inside it only (the timeline stays append only for everyone else, and
// `version` is not bumped), so it needs the owner of the tables (spec 0039, AC-3).
const stampedTables = [
  'case_file',
  'case_event',
  'case_person',
  'case_section',
  'case_link',
] as const

async function restamp(story: Story, start: Date): Promise<void> {
  if (story.marks.length === 0) return
  const owner = story.owner
  await owner.query('begin')
  try {
    for (const table of stampedTables) {
      await owner.query(`alter table ${table} disable trigger user`)
    }
    const until = story.marks.map((m) => m.until)
    const from = [start, ...until.slice(0, -1)]
    const moments = story.marks.map((m) => m.moment)
    for (const table of stampedTables) {
      for (const column of ['created_at', 'updated_at']) {
        await owner.query(
          `update ${table} t set ${column} = r.moment
             from school s,
                  unnest($2::timestamptz[], $3::timestamptz[], $4::timestamptz[])
                    as r (after, until, moment)
            where s.id = t.school_id and s.slug = $1
              and t.${column} > r.after and t.${column} <= r.until`,
          [storySchool, from, until, moments],
        )
      }
    }
    // Numbers follow the dates, as if the cases came in over the year: each type at Nord is
    // numbered again by when its cases were made (no event body holds a number).
    await owner.query(
      `update case_file c set number = r.n + 1000000
         from (select f.id, row_number() over (
                 partition by f.type order by f.created_at, f.id) as n
                 from case_file f join school s on s.id = f.school_id
                where s.slug = $1) r
        where r.id = c.id`,
      [storySchool],
    )
    await owner.query(
      `update case_file c set number = c.number - 1000000
         from school s
        where s.id = c.school_id and s.slug = $1 and c.number > 1000000`,
      [storySchool],
    )
    for (const table of stampedTables) {
      await owner.query(`alter table ${table} enable trigger user`)
    }
    await owner.query('commit')
  } catch (error) {
    await owner.query('rollback')
    throw error
  }
}
