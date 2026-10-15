import { err, ok } from '@gront-lys/core/result'
import {
  type InviteMemberForm,
  inviteExpiresAt,
  memberActions,
  type PersonAction,
  type PersonState,
  personState,
  type SchoolRole,
} from '@gront-lys/core/tenancy'
import {
  changeMemberRole,
  deactivateMember,
  inviteMember,
  listPeople,
  type RequestFacts,
  reactivateMember,
  resendMemberInvite,
  resetMemberTwoFactor,
  sendMemberReset,
  withdrawMemberInvite,
} from '@gront-lys/db'
import type { SchoolHandlerContext } from '#/features/access/school-fn'
import {
  type DeliveryChoice,
  type DeliveryDeps,
  planDelivery,
  sentAnswer,
} from '#/features/invite/delivery'

// The people page's server function bodies (spec 0010), run by `schoolHandler` on the app role
// for the active faglig leder only. Kept apart from server.ts so integration tests drive them
// through `runSchoolAction`.

type Ctx<D> = SchoolHandlerContext<D>

export type Person = {
  readonly id: string
  readonly name: string
  readonly role: InviteMemberForm['role'] | 'faglig_leder'
  readonly state: PersonState
  // The quiet "To-trinns på" tag (spec 0014, AC-11).
  readonly twoFactorEnabled: boolean
  readonly actions: readonly PersonAction[]
}

// One page of people (AC-1), each with its status column and the actions its row offers.
export async function listPeopleAction(
  { tx, scope, data }: Ctx<{ page: number; showDeactivated: boolean }>,
  now = new Date(),
  // Whether this deployment sends email at all (AC-12); off hides nothing, it only disables the
  // buttons that would queue one.
  emailEnabled = true,
) {
  const listed = await listPeople(tx, {
    page: data.page,
    showDeactivated: data.showDeactivated,
  })
  // Only an open school opens in full; a closed one opens read only for its leader (spec 0002).
  const schoolStatus = scope.access === 'read_only' ? 'closed' : 'active'
  const people: Person[] = listed.rows.map((row) => ({
    id: row.id,
    name: [row.givenName, row.familyName].filter(Boolean).join(' '),
    role: row.role,
    state: personState(
      row.status,
      row.inviteExpiresAt ? { expiresAt: row.inviteExpiresAt } : undefined,
      row.inviteEmail,
      now,
    ),
    twoFactorEnabled: row.twoFactorEnabled,
    actions: memberActions(row, scope.memberId, schoolStatus),
  }))
  return ok({
    people,
    page: listed.page,
    pageCount: listed.pageCount,
    readOnly: scope.access === 'read_only',
    emailEnabled,
    now,
  })
}

type InviteDeps = DeliveryDeps & { readonly now?: Date }

// "Inviter person" (AC-3 to AC-5): by email, the main way, or a link answered once. A raw token
// is in this answer only: never stored, logged or queued.
export async function inviteMemberAction(
  {
    tx,
    userId,
    scope,
    data,
  }: Ctx<InviteMemberForm & { delivery: DeliveryChoice }>,
  deps: InviteDeps,
) {
  const now = deps.now ?? new Date()
  const { delivery, token } = planDelivery(data.delivery, deps)
  const invited = await inviteMember(tx, {
    schoolId: scope.schoolId,
    actorUserId: userId,
    actorMemberId: scope.memberId,
    givenName: data.givenName,
    familyName: data.familyName,
    email: data.email,
    role: data.role,
    delivery,
    expiresAt: inviteExpiresAt(now),
    now,
  })
  if (!invited.ok) return invited
  return ok(sentAnswer(token, data.email, deps.baseURL))
}

// "Send på e-post igjen" and "Kopier ny lenke" on a waiting invite, expired or not (AC-5).
export async function resendMemberInviteAction(
  {
    tx,
    userId,
    scope,
    data,
  }: Ctx<{ memberId: string; delivery: DeliveryChoice }>,
  deps: InviteDeps,
) {
  const now = deps.now ?? new Date()
  const { delivery, token } = planDelivery(data.delivery, deps)
  const resent = await resendMemberInvite(tx, {
    schoolId: scope.schoolId,
    actorUserId: userId,
    actorMemberId: scope.memberId,
    memberId: data.memberId,
    delivery,
    expiresAt: inviteExpiresAt(now),
    now,
  })
  if (!resent.ok) return resent
  return ok(sentAnswer(token, resent.value.email, deps.baseURL))
}

// "Trekk tilbake" (AC-5): the link stops working and the member waits for nobody.
export async function withdrawMemberInviteAction(
  { tx, scope, data }: Ctx<{ memberId: string }>,
  now = new Date(),
) {
  return withdrawMemberInvite(tx, {
    schoolId: scope.schoolId,
    actorMemberId: scope.memberId,
    memberId: data.memberId,
    now,
  })
}

// "Deaktiver" (AC-9): the person stops reaching this school from the next request.
export async function deactivateMemberAction(
  { tx, scope, data }: Ctx<{ memberId: string }>,
  now = new Date(),
) {
  return deactivateMember(tx, {
    schoolId: scope.schoolId,
    actorMemberId: scope.memberId,
    memberId: data.memberId,
    now,
  })
}

// "Aktiver igjen" (AC-10).
export async function reactivateMemberAction(
  { tx, scope, data }: Ctx<{ memberId: string }>,
  now = new Date(),
) {
  return reactivateMember(tx, {
    schoolId: scope.schoolId,
    actorMemberId: scope.memberId,
    memberId: data.memberId,
    now,
  })
}

// "Endre rolle" (AC-11), refused while the person still holds a deputy area.
export async function changeMemberRoleAction(
  { tx, scope, data }: Ctx<{ memberId: string; to: SchoolRole }>,
  now = new Date(),
) {
  return changeMemberRole(tx, {
    schoolId: scope.schoolId,
    actorMemberId: scope.memberId,
    memberId: data.memberId,
    to: data.to,
    now,
  })
}

export type ResetDeps = {
  readonly now?: Date
  // The spec 0006 per email reset count: true when that address is over its limit.
  readonly countEmail: (email: string) => Promise<boolean>
  // Better Auth's own reset path, run on the server for the address it never answers (AC-12).
  readonly send: (email: string) => Promise<void>
  readonly emailEnabled: boolean
}

// "Send e-post for nytt passord" (AC-12): the reset goes only to the person's own address, and
// the leader learns nothing but that it is queued.
export async function sendMemberResetAction(
  { tx, scope, data }: Ctx<{ memberId: string }>,
  deps: ResetDeps,
) {
  if (!deps.emailEnabled) return err('email_disabled')
  return sendMemberReset(tx, {
    schoolId: scope.schoolId,
    actorMemberId: scope.memberId,
    memberId: data.memberId,
    now: deps.now ?? new Date(),
    countEmail: deps.countEmail,
    send: deps.send,
  })
}

export type TwoFactorResetDeps = {
  readonly now?: Date
  // Whether this deployment sends email at all; off still resets, with no notice.
  readonly emailEnabled: boolean
  readonly newDeliveryId: () => string
  readonly facts: RequestFacts
}

// "Tilbakestill to-trinns" (spec 0014, AC-11): the person's two factor goes, every session of
// theirs ends, and the notice goes to their own address.
export async function resetMemberTwoFactorAction(
  { tx, scope, data }: Ctx<{ memberId: string }>,
  deps: TwoFactorResetDeps,
) {
  return resetMemberTwoFactor(tx, {
    schoolId: scope.schoolId,
    actorMemberId: scope.memberId,
    memberId: data.memberId,
    now: deps.now ?? new Date(),
    noticeDeliveryId: deps.emailEnabled ? deps.newDeliveryId() : undefined,
    facts: deps.facts,
  })
}
