import { can } from '@gront-lys/core/access'
import { osloDay } from '@gront-lys/core/oslo'
import {
  type AddCompetenceForm,
  type AuthorisationShown,
  type AuthorisationState,
  areasNeedingClass,
  authorisableClasses,
  authorisationState,
  type CardEditable,
  type EmploymentStatus,
  editableSections,
  firstAidMissing,
  healthWarning,
  latestCheck,
  type RemoveCompetenceForm,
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
import type { DeputyArea, MemberRole } from '@gront-lys/core/tenancy'
import {
  type AuthorisationRow,
  addTeacherCompetence,
  type CompetenceRow,
  competenceMemberId,
  licenceClasses,
  listTeachers,
  readAuthorisations,
  readHeldAreas,
  readTeacherCard,
  removeTeacherCompetence,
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

type HealthWarning = 'expired' | 'expiring' | undefined

export type TeacherListRow = {
  readonly id: string
  readonly name: string
  readonly role: MemberRole
  readonly email: string | undefined
  readonly mobile: string | undefined
  readonly status: EmploymentStatus
  readonly healthValidUntil: string | undefined
  readonly healthWarning: HealthWarning
  readonly tgk: boolean
  readonly tim: boolean
  readonly firstAid: boolean
  readonly firstAidMissing: boolean
}

const nameOf = (m: {
  readonly givenName: string | undefined
  readonly familyName: string | undefined
}) => [m.givenName, m.familyName].filter(Boolean).join(' ')

// "Lærere" (AC-2, AC-3): one page, with the warnings computed in core over the fetched rows.
export async function listTeachersAction(
  {
    tx,
    data,
  }: Ctx<{
    readonly q?: string | undefined
    readonly status: TeacherListStatus
    readonly page: number
  }>,
  now = new Date(),
) {
  const today = osloDay(now)
  const listed = await listTeachers(tx, {
    q: data.q,
    status: data.status,
    page: data.page,
  })
  const rows: TeacherListRow[] = listed.rows.map((row) => ({
    id: row.id,
    name: nameOf(row),
    role: row.role,
    email: row.email,
    mobile: row.profile.mobile,
    status: shownEmploymentStatus(row, row.profile),
    healthValidUntil: row.healthValidUntil,
    healthWarning: healthWarning(row.healthValidUntil, today),
    tgk: row.profile.teachesTgk,
    tim: row.profile.teachesTim,
    firstAid: row.profile.teachesFirstAid,
    firstAidMissing: firstAidMissing(
      row.profile.teachesFirstAid,
      row.firstAidApprovals,
      today,
    ),
  }))
  return ok({ rows, page: listed.page, pageCount: listed.pageCount, today })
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

function authorisationsView(
  rows: readonly AuthorisationRow[],
  classes: readonly { readonly code: string; readonly label: string }[],
  today: string,
  left: boolean,
  heldAreas: Parameters<typeof areasNeedingClass>[1],
): AuthorisationsView {
  const views: AuthorisationView[] = rows.map((row) => {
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
      endWarnings: row.endedOn
        ? []
        : areasNeedingClass(row.classCode, heldAreas),
      latest: latest && {
        shown: latest.shown,
        shownNote: latest.shownNote,
        checkedOn: latest.checkedOn,
        validUntil: latest.validUntil,
        confirmedBy: latest.confirmedBy && nameOf(latest.confirmedBy),
      },
    }
  })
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
    | { readonly validUntil: string; readonly version: number }
    | undefined
  readonly healthWarning: HealthWarning
  readonly firstAidMissing: boolean
  readonly competences: {
    readonly current: readonly CompetenceRow[]
    readonly expired: readonly CompetenceRow[]
  }
  readonly authorisations: AuthorisationsView
  readonly editable: CardEditable
  readonly isSelf: boolean
  // Whether the "Tilbake til lærere" link leads anywhere (`teacher.list`).
  readonly canList: boolean
  readonly readOnly: boolean
  readonly today: string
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
  const [authorisations, classes, heldAreas] = await Promise.all([
    readAuthorisations(tx, card.member.id),
    licenceClasses(tx),
    readHeldAreas(tx, card.member.id),
  ])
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
    healthWarning: healthWarning(card.health?.validUntil, today),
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
    editable: editableSections(actor, card.member, card.profile, readOnly),
    isSelf: card.member.id === scope.memberId,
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

// "Helseattest" (AC-7): no `validUntil` removes the date.
export function saveTeacherHealthAction(
  { tx, scope, data }: Ctx<TeacherHealthForm>,
  now = new Date(),
) {
  return saveTeacherHealth(tx, {
    ...writer(scope, data.memberId, now),
    version: data.version,
    validUntil: data.validUntil,
    today: osloDay(now),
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
