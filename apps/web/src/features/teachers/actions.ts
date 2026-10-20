import { can } from '@gront-lys/core/access'
import { hospitering, hospiteringObservedRoles } from '@gront-lys/core/cases'
import { osloDay } from '@gront-lys/core/oslo'
import {
  type AddCompetenceForm,
  type AddContinuingEducationForm,
  type ApprovalPeriodForm,
  type ApprovalStatus,
  type AuthorisationShown,
  type AuthorisationState,
  approvalStatus,
  areasNeedingClass,
  authorisableClasses,
  authorisationState,
  type CardEditable,
  classesCell,
  deputyEligibility,
  type EmploymentStatus,
  editableSections,
  firstAidMissing,
  healthState,
  isActiveAuthorisation,
  latestCheck,
  leaderCoversArea,
  type RemoveCompetenceForm,
  type RemoveContinuingEducationForm,
  type RequirementState,
  type SaveCompetenceForm,
  shownEmploymentStatus,
  sortAuthorisations,
  sortCompetences,
  type TeacherContactForm,
  type TeacherEmploymentForm,
  type TeacherHealthForm,
  type TeacherListStatus,
  type TeacherProfile,
  type TeacherTeachingForm,
} from '@gront-lys/core/people'
import { err, ok } from '@gront-lys/core/result'
import type {
  DeputyArea,
  MemberRole,
  MemberStatus,
} from '@gront-lys/core/tenancy'
import {
  type AuthorisationRow,
  addContinuingEducation,
  addTeacherCompetence,
  type CompetenceRow,
  type ContinuingEducationRecord,
  competenceMemberId,
  type DeputySection,
  licenceClasses,
  listTeachers,
  readAuthorisations,
  readAuthorisationsOf,
  readDeputySection,
  readTeacherCard,
  removeContinuingEducation,
  removeTeacherCompetence,
  saveApprovalPeriod,
  saveTeacherCompetence,
  saveTeacherContact,
  saveTeacherEmployment,
  saveTeacherHealth,
  saveTeacherTeaching,
} from '@gront-lys/db'
import type { SchoolHandlerContext } from '#/features/access/school-fn'

// The teacher list and card's server function bodies (spec 0013), run by `schoolHandler` on the
// app role. Kept apart from server.ts so integration tests drive them through `runSchoolAction`.
// `now` is read at the edge: the Oslo day for every warning and every "not after today".

type Ctx<D> = SchoolHandlerContext<D>

export type TeacherListRow = {
  readonly id: string
  readonly name: string
  readonly role: MemberRole
  readonly email: string | undefined
  readonly mobile: string | undefined
  readonly status: EmploymentStatus
  // Spec 0023, AC-13: the delivery day, and "Mangler" or "Skal leveres" from core's
  // `healthState`, the board's own rule; none for someone who has left.
  readonly healthDeliveredOn: string | undefined
  readonly healthState: RequirementState | undefined
  readonly tgk: boolean
  readonly tim: boolean
  readonly firstAid: boolean
  readonly firstAidMissing: boolean
  // "Klasser" (spec 0015, AC-12): active class codes in class order, and "(venter)".
  readonly classes: readonly string[]
  readonly classesWaiting: boolean
}

const nameOf = (m: {
  readonly givenName: string | undefined
  readonly familyName: string | undefined
}) => [m.givenName, m.familyName].filter(Boolean).join(' ')

// "Lærere" (AC-2, AC-3): one page, with the warnings and the "Klasser" cell computed in core
// over the fetched rows, and the "Klasse" filter's choices (spec 0015, AC-12).
export async function listTeachersAction(
  {
    tx,
    data,
  }: Ctx<{
    readonly q?: string | undefined
    readonly status: TeacherListStatus
    readonly page: number
    readonly classCode?: string | undefined
  }>,
  now = new Date(),
) {
  const today = osloDay(now)
  const listed = await listTeachers(tx, {
    q: data.q,
    status: data.status,
    page: data.page,
    classFilter: data.classCode ? { code: data.classCode, today } : undefined,
  })
  const [authorisations, classes] = await Promise.all([
    readAuthorisationsOf(
      tx,
      listed.rows.map((row) => row.id),
    ),
    licenceClasses(tx),
  ])
  const rows: TeacherListRow[] = listed.rows.map((row) => {
    const cell = classesCell(
      authorisations.get(row.id) ?? [],
      row,
      row.profile,
      today,
    )
    return {
      id: row.id,
      name: nameOf(row),
      role: row.role,
      email: row.email,
      mobile: row.profile.mobile,
      status: shownEmploymentStatus(row, row.profile),
      healthDeliveredOn: row.healthDeliveredOn,
      healthState:
        shownEmploymentStatus(row, row.profile) === 'left'
          ? undefined
          : healthState(row.healthDeliveredOn, row.approvalPeriodEndsOn, today),
      tgk: row.profile.teachesTgk,
      tim: row.profile.teachesTim,
      firstAid: row.profile.teachesFirstAid,
      firstAidMissing: firstAidMissing(
        row.profile.teachesFirstAid,
        row.firstAidApprovals,
        today,
      ),
      classes: cell.codes,
      classesWaiting: cell.waiting,
    }
  })
  return ok({
    rows,
    page: listed.page,
    pageCount: listed.pageCount,
    today,
    classChoices: authorisableClasses(classes),
  })
}

// One check in "Vis kontroller" (AC-7). `confirmedBy` is undefined for an anonymised confirmer
// ("Navn fjernet"); `confirmedOn` is the Oslo day it was confirmed.
export type AuthorisationCheckView = {
  readonly id: string
  readonly shown: AuthorisationShown
  readonly shownNote: string | undefined
  readonly checkedOn: string
  readonly validUntil: string
  readonly confirmedBy: string | undefined
  readonly confirmedOn: string
}

// One class authorisation as the card shows it (spec 0015, AC-2): its state worked out in core,
// the latest check, every check newest first (AC-7), what "Avslutt" checks its day against, and
// the deputy areas the member holds that need this class (the warning on "Avslutt", AC-5).
export type AuthorisationView = {
  readonly id: string
  readonly version: number
  readonly classCode: string
  readonly classLabel: string
  readonly sortOrder: number
  readonly state: AuthorisationState
  readonly endedOn: string | undefined
  readonly createdDay: string
  readonly checks: readonly AuthorisationCheckView[]
  readonly endWarnings: readonly DeputyArea[]
  readonly latest:
    | {
        readonly shown: AuthorisationShown
        readonly shownNote: string | undefined
        readonly checkedOn: string
        readonly validUntil: string
        readonly confirmedBy: string | undefined
      }
    | undefined
}

export type AuthorisationsView = {
  readonly current: readonly AuthorisationView[]
  readonly history: readonly AuthorisationView[]
  // "Legg til klasser" (AC-3): every class but B78 with no current row, in class order.
  readonly addable: readonly { readonly code: string; readonly label: string }[]
}

// One row as the card and the readiness board show it. `heldAreas` gives "Avslutt" its warning.
export function authorisationView(
  row: AuthorisationRow,
  today: string,
  heldAreas: Parameters<typeof areasNeedingClass>[1],
): AuthorisationView {
  const latest = latestCheck(row.checks)
  const checks = [...row.checks]
    .sort(
      (a, b) =>
        b.confirmedAt.getTime() - a.confirmedAt.getTime() ||
        (b.id < a.id ? -1 : 1),
    )
    .map((c) => ({
      id: c.id,
      shown: c.shown,
      shownNote: c.shownNote,
      checkedOn: c.checkedOn,
      validUntil: c.validUntil,
      confirmedBy: c.confirmedBy && nameOf(c.confirmedBy),
      confirmedOn: osloDay(c.confirmedAt),
    }))
  return {
    id: row.id,
    version: row.version,
    classCode: row.classCode,
    classLabel: row.classLabel,
    sortOrder: row.sortOrder,
    state: authorisationState(row, row.checks, today),
    endedOn: row.endedOn,
    createdDay: osloDay(row.createdAt),
    checks,
    endWarnings: row.endedOn ? [] : areasNeedingClass(row.classCode, heldAreas),
    latest: latest && {
      shown: latest.shown,
      shownNote: latest.shownNote,
      checkedOn: latest.checkedOn,
      validUntil: latest.validUntil,
      confirmedBy: latest.confirmedBy && nameOf(latest.confirmedBy),
    },
  }
}

function authorisationsView(
  rows: readonly AuthorisationRow[],
  classes: readonly { readonly code: string; readonly label: string }[],
  today: string,
  left: boolean,
  heldAreas: Parameters<typeof areasNeedingClass>[1],
): AuthorisationsView {
  const views = rows.map((row) => authorisationView(row, today, heldAreas))
  const { current, history } = sortAuthorisations(views, (v) => v.endedOn)
  const held = new Set(current.map((v) => v.classCode))
  return {
    current,
    history,
    // A leaver gets no new class (the add refuses it), so the card offers none.
    addable: left
      ? []
      : authorisableClasses(classes).filter((c) => !held.has(c.code)),
  }
}

// One area of "Faglig medansvarlig" (spec 0015, AC-8, AC-9). `held` is this member's own current
// assignment; `holder` is another member holding it. `eligibility` says why "Tildel" is off.
export type DeputyAreaView = {
  readonly area: DeputyArea
  readonly offeredClasses: readonly string[]
  readonly held:
    | { readonly assignmentId: string; readonly since: string }
    | undefined
  readonly holder: { readonly id: string; readonly name: string } | undefined
  readonly eligibility:
    | { readonly ok: true }
    | { readonly ok: false; readonly reason: 'no_offered_classes' }
    | {
        readonly ok: false
        readonly reason: 'missing'
        readonly classes: readonly string[]
      }
  readonly leaderCovers: boolean
}

export type DeputyView = {
  // Whether this card has the section at all: a teacher or a deputy.
  readonly shown: boolean
  // "Tildel" for the leader on an active teacher or deputy still at the school (AC-9).
  readonly canAssign: boolean
  readonly areas: readonly DeputyAreaView[]
  readonly history: DeputySection['history']
  // A deputy with no current area (AC-8).
  readonly noArea: boolean
}

function deputyView(
  section: DeputySection,
  card: {
    readonly member: {
      readonly id: string
      readonly role: MemberRole
      readonly status: MemberStatus
    }
    readonly profile: { readonly employmentStatus: EmploymentStatus }
  },
  leader: boolean,
): DeputyView {
  const { member } = card
  const areas = section.areas.map((a): DeputyAreaView => {
    const mine = a.holder?.memberId === member.id ? a.holder : undefined
    const other = a.holder && !mine ? a.holder : undefined
    const eligible = deputyEligibility(
      member,
      card.profile,
      section.memberActiveClasses,
      a.offeredClasses,
    )
    return {
      area: a.area,
      offeredClasses: a.offeredClasses,
      held: mine && { assignmentId: mine.assignmentId, since: mine.assignedOn },
      holder: other && { id: other.memberId, name: nameOf(other) },
      eligibility: eligible.ok
        ? { ok: true }
        : eligible.error === 'no_offered_classes' ||
            eligible.error === 'not_allowed'
          ? { ok: false, reason: 'no_offered_classes' }
          : { ok: false, reason: 'missing', classes: eligible.error.missing },
      leaderCovers: leaderCoversArea(
        section.leaderActiveClasses,
        a.offeredClasses,
      ),
    }
  })
  return {
    shown: member.role === 'teacher' || member.role === 'deputy_lead',
    canAssign:
      leader &&
      member.status === 'active' &&
      (member.role === 'teacher' || member.role === 'deputy_lead') &&
      card.profile.employmentStatus !== 'left',
    // The card's own teacher or deputy sees only their own areas, never another holder (AC-1).
    areas: leader ? areas : areas.filter((a) => a.held !== undefined),
    history: section.history,
    noArea:
      leader &&
      member.role === 'deputy_lead' &&
      areas.every((a) => a.held === undefined),
  }
}

export type TeacherCardView = {
  readonly memberId: string
  readonly name: string
  readonly role: MemberRole
  readonly email: string | undefined
  readonly deactivated: boolean
  // An active member whose profile is still `left` (AC-4).
  readonly reactivated: boolean
  readonly status: EmploymentStatus
  readonly profile: TeacherProfile
  readonly profileVersion: number | undefined
  readonly showHealth: boolean
  readonly health:
    | { readonly deliveredOn: string; readonly version: number }
    | undefined
  // "Godkjenning og etterutdanning" (spec 0023), shown with the health date to the leader and the
  // person only (AC-14): the period worked out in core, what each part owed stands at, and
  // whether the delivery counts for this period.
  readonly approval: ApprovalView | undefined
  readonly firstAidMissing: boolean
  readonly competences: {
    readonly current: readonly CompetenceRow[]
    readonly expired: readonly CompetenceRow[]
  }
  readonly authorisations: AuthorisationsView
  readonly deputy: DeputyView
  readonly editable: CardEditable
  readonly isSelf: boolean
  // "Planlegg hospitering" (spec 0026, AC-2): a leader on another active teacher's or deputy's card.
  readonly plansHospitering: boolean
  // Whether the "Tilbake til lærere" link leads anywhere (`teacher.list`).
  readonly canList: boolean
  readonly readOnly: boolean
  readonly today: string
}

export type ApprovalView = ApprovalStatus<ContinuingEducationRecord> & {
  readonly version: number | undefined
}

async function cardFor(
  { tx, actor, scope }: Ctx<unknown>,
  memberId: string,
  now: Date,
) {
  const today = osloDay(now)
  const showHealth = can(actor, {
    kind: 'school',
    key: 'teacher.viewHealth',
    targetMemberId: memberId,
  }).ok
  const card = await readTeacherCard(tx, { memberId, withHealth: showHealth })
  if (!card) return err('not_found')
  const leader = can(actor, { kind: 'school', key: 'deputyArea.assign' }).ok
  const [authorisations, classes, deputy] = await Promise.all([
    readAuthorisations(tx, card.member.id),
    licenceClasses(tx),
    readDeputySection(tx, {
      memberId: card.member.id,
      memberStatus: card.member.status,
      leaderId: leader ? scope.memberId : undefined,
      today,
    }),
  ])
  const heldAreas = deputy.areas.filter(
    (a) => a.holder?.memberId === card.member.id,
  )
  const readOnly = scope.access === 'read_only'
  const view: TeacherCardView = {
    memberId: card.member.id,
    name: nameOf(card.member),
    role: card.member.role,
    email: card.email,
    deactivated: card.member.status === 'deactivated',
    reactivated:
      card.member.status !== 'deactivated' &&
      card.profile.employmentStatus === 'left',
    status: shownEmploymentStatus(card.member, card.profile),
    profile: card.profile,
    profileVersion: card.profileVersion,
    showHealth,
    health: card.health,
    approval: showHealth
      ? {
          ...approvalStatus(
            {
              role: card.member.role,
              periodEndsOn: card.approvalPeriod?.endsOn,
              healthDeliveredOn: card.health?.deliveredOn,
              rows: card.continuingEducation,
              activeClassCodes: authorisations
                .filter((row) =>
                  isActiveAuthorisation(
                    authorisationState(row, row.checks, today),
                    card.member,
                    card.profile,
                  ),
                )
                .map((row) => row.classCode),
            },
            today,
          ),
          version: card.approvalPeriod?.version,
        }
      : undefined,
    firstAidMissing: firstAidMissing(
      card.profile.teachesFirstAid,
      card.competences,
      today,
    ),
    competences: sortCompetences(card.competences, today),
    authorisations: authorisationsView(
      authorisations,
      classes,
      today,
      card.profile.employmentStatus === 'left',
      heldAreas,
    ),
    deputy: deputyView(deputy, card, leader),
    editable: editableSections(actor, card.member, card.profile, readOnly),
    isSelf: card.member.id === scope.memberId,
    plansHospitering:
      !readOnly &&
      card.member.status === 'active' &&
      card.member.id !== scope.memberId &&
      hospiteringObservedRoles.some((role) => role === card.member.role) &&
      can(actor, {
        kind: 'create',
        type: 'hospitering',
        audience: hospitering.defaultAudience,
        area: undefined,
        ownerIsDefault: true,
        category: 'leader',
      }).ok,
    canList: can(actor, { kind: 'school', key: 'teacher.list' }).ok,
    readOnly,
    today,
  }
  return ok(view)
}

// One card (AC-1, AC-4, AC-5): the header and every section, the health date only for the leader
// and the card's own person.
export function getTeacherCardAction(
  ctx: Ctx<{ readonly memberId: string }>,
  now = new Date(),
) {
  return cardFor(ctx, ctx.data.memberId, now)
}

// "Mitt lærerkort" (AC-1): the signed in member's own card. Office has none.
export function getMyTeacherCardAction(ctx: Ctx<unknown>, now = new Date()) {
  const allowed = can(ctx.actor, {
    kind: 'school',
    key: 'teacher.viewCard',
    targetMemberId: ctx.scope.memberId,
  })
  if (!allowed.ok) return Promise.resolve(err('not_found'))
  return cardFor(ctx, ctx.scope.memberId, now)
}

const writer = (scope: Ctx<unknown>['scope'], memberId: string, now: Date) => ({
  schoolId: scope.schoolId,
  actorMemberId: scope.memberId,
  actorRole: scope.role,
  memberId,
  now,
})

// "Kontakt" (AC-6): the leader on any card; the card's own teacher or deputy only their mobile,
// only while the switch is on (core and the guard trigger check the switch).
export async function saveTeacherContactAction(
  { tx, actor, scope, data }: Ctx<TeacherContactForm>,
  now = new Date(),
) {
  const allowed = can(actor, {
    kind: 'school',
    key:
      actor.role === 'faglig_leder'
        ? 'teacher.editCard'
        : 'teacher.editOwnContact',
    targetMemberId: data.memberId,
  })
  if (!allowed.ok) {
    return allowed.error === 'read_only' ? allowed : err('not_allowed')
  }
  return saveTeacherContact(tx, {
    ...writer(scope, data.memberId, now),
    version: data.version,
    mobile: data.mobile,
    canEditContact: data.canEditContact,
  })
}

// "Ansettelse" (AC-8, AC-9), the leaving included.
export function saveTeacherEmploymentAction(
  { tx, scope, data }: Ctx<TeacherEmploymentForm>,
  now = new Date(),
) {
  return saveTeacherEmployment(tx, {
    ...writer(scope, data.memberId, now),
    version: data.version,
    status: data.status,
    employedFrom: data.employedFrom,
    employedTo: data.employedTo,
    today: osloDay(now),
  })
}

// "Helseattest" (AC-7, spec 0023 AC-3): no `deliveredOn` removes the date.
export function saveTeacherHealthAction(
  { tx, scope, data }: Ctx<TeacherHealthForm>,
  now = new Date(),
) {
  return saveTeacherHealth(tx, {
    ...writer(scope, data.memberId, now),
    version: data.version,
    deliveredOn: data.deliveredOn,
    today: osloDay(now),
  })
}

// "Godkjenningsperioden slutter" (spec 0023, AC-1): no `periodEndsOn` removes the date.
export function saveApprovalPeriodAction(
  { tx, scope, data }: Ctx<ApprovalPeriodForm>,
  now = new Date(),
) {
  return saveApprovalPeriod(tx, {
    ...writer(scope, data.memberId, now),
    version: data.version,
    periodEndsOn: data.periodEndsOn,
    today: osloDay(now),
  })
}

// "Registrer fullført del" (spec 0023, AC-5).
export function addContinuingEducationAction(
  { tx, scope, data }: Ctx<AddContinuingEducationForm>,
  now = new Date(),
) {
  return addContinuingEducation(tx, {
    ...writer(scope, data.memberId, now),
    part: data.part,
    completedOn: data.completedOn,
    today: osloDay(now),
  })
}

// "Fjern" on a part row (spec 0023, AC-5).
export function removeContinuingEducationAction(
  { tx, scope, data }: Ctx<RemoveContinuingEducationForm>,
  now = new Date(),
) {
  return removeContinuingEducation(tx, {
    ...writer(scope, data.memberId, now),
    id: data.id,
  })
}

// "Undervisning" (AC-10).
export function saveTeacherTeachingAction(
  { tx, scope, data }: Ctx<TeacherTeachingForm>,
  now = new Date(),
) {
  return saveTeacherTeaching(tx, {
    ...writer(scope, data.memberId, now),
    version: data.version,
    tgk: data.tgk,
    tim: data.tim,
    firstAid: data.firstAid,
  })
}

// "Legg til kompetanse" (AC-11).
export function addTeacherCompetenceAction(
  { tx, scope, data }: Ctx<AddCompetenceForm>,
  now = new Date(),
) {
  const { memberId, ...fields } = data
  return addTeacherCompetence(tx, {
    ...writer(scope, memberId, now),
    ...fields,
    today: osloDay(now),
  })
}

// "Endre" on a competence (AC-11): the card is the row's member's.
export async function saveTeacherCompetenceAction(
  { tx, scope, data }: Ctx<SaveCompetenceForm>,
  now = new Date(),
) {
  const memberId = await competenceMemberId(tx, data.id)
  if (!memberId) return err('stale')
  return saveTeacherCompetence(tx, {
    ...writer(scope, memberId, now),
    ...data,
    today: osloDay(now),
  })
}

// "Fjern" (AC-11).
export async function removeTeacherCompetenceAction(
  { tx, scope, data }: Ctx<RemoveCompetenceForm>,
  now = new Date(),
) {
  const memberId = await competenceMemberId(tx, data.id)
  if (!memberId) return err('stale')
  return removeTeacherCompetence(tx, {
    ...writer(scope, memberId, now),
    id: data.id,
    version: data.version,
  })
}
