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
  inviteLink,
  inviteMember,
  inviteTokenHash,
  listPeople,
  newInviteToken,
} from '@gront-lys/db'
import type { SchoolHandlerContext } from '#/features/access/school-fn'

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

type InviteDeps = {
  readonly baseURL: string
  readonly now?: Date
  readonly newToken?: () => string
}

// "Inviter person" with "Lag lenke i stedet" (AC-3 to AC-5): the link, answered once. Its raw
// token is in this answer only: never stored, logged or queued.
export async function inviteMemberAction(
  { tx, userId, scope, data }: Ctx<InviteMemberForm>,
  deps: InviteDeps,
) {
  const now = deps.now ?? new Date()
  const token = (deps.newToken ?? newInviteToken)()
  const invited = await inviteMember(tx, {
    schoolId: scope.schoolId,
    actorUserId: userId,
    actorMemberId: scope.memberId,
    givenName: data.givenName,
    familyName: data.familyName,
    email: data.email,
    role: data.role,
    delivery: { kind: 'link', tokenHash: inviteTokenHash(token) },
    expiresAt: inviteExpiresAt(now),
    now,
  })
  if (!invited.ok) return invited
  return ok({ link: inviteLink(deps.baseURL, token) })
}
