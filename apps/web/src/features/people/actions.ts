import { ok } from '@gront-lys/core/result'
import {
  type InviteMemberForm,
  inviteExpiresAt,
  memberActions,
  type PersonAction,
  type PersonState,
  personState,
} from '@gront-lys/core/tenancy'
import {
  inviteMember,
  listPeople,
  resendMemberInvite,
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
  readonly actions: readonly PersonAction[]
}

// One page of people (AC-1), each with its status column and the actions its row offers.
export async function listPeopleAction(
  { tx, scope, data }: Ctx<{ page: number; showDeactivated: boolean }>,
  now = new Date(),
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
    actions: memberActions(row, scope.memberId, schoolStatus),
  }))
  return ok({
    people,
    page: listed.page,
    pageCount: listed.pageCount,
    readOnly: scope.access === 'read_only',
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
