import {
  type CreateSchoolForm,
  type DpaFields,
  dpaDateAllowed,
  type InviteLeaderForm,
} from '@gront-lys/core/platform'
import { err, ok } from '@gront-lys/core/result'
import { inviteExpiresAt } from '@gront-lys/core/tenancy'
import {
  closeSchool,
  countSchoolsWithOrgNumber,
  createSchool,
  inviteLeader,
  listSchoolsForAdmin,
  type RequestFacts,
  readSchoolForAdmin,
  recordDpa,
  renameSchool,
  resendLeaderInvite,
  resetLeaderTwoFactor,
  setSchoolStatus,
  withdrawLeaderInvite,
} from '@gront-lys/db'
import type { PlatformHandlerContext } from '#/features/access/platform-fn'
import {
  type DeliveryChoice,
  type DeliveryDeps as InviteDeps,
  planDelivery,
  sentAnswer,
} from '#/features/invite/delivery'

// The admin server functions' bodies (spec 0008), run by `platformHandler` on the platform role.
// Kept apart from server.ts so integration tests drive them through `runPlatformAction`.

type Ctx<D> = PlatformHandlerContext<D>

export async function listSchoolsAction({
  tx,
  data,
  now,
}: Ctx<{ page: number }>) {
  return ok(await listSchoolsForAdmin(tx, { page: data.page, now }))
}

export async function getSchoolAction({
  tx,
  data,
  now,
}: Ctx<{ schoolId: string }>) {
  const found = await readSchoolForAdmin(tx, { schoolId: data.schoolId, now })
  return found ? ok(found) : err('not_found')
}

export async function checkOrgNumberAction({
  tx,
  data,
}: Ctx<{ orgNumber: string }>) {
  return ok({
    sharedWith: await countSchoolsWithOrgNumber(tx, {
      orgNumber: data.orgNumber,
    }),
  })
}

export async function createSchoolAction({
  tx,
  userId,
  data,
  now,
}: Ctx<CreateSchoolForm>) {
  if (data.dpa && !dpaDateAllowed(data.dpa.signedOn, now)) {
    return err('date_in_future')
  }
  return createSchool(tx, {
    actorUserId: userId,
    displayName: data.displayName,
    slug: data.slug,
    orgNumber: data.orgNumber,
    dpa: data.dpa,
  })
}

// Records or corrects the agreement (AC-6): all three fields, the date not after today, against
// the row version the page loaded, in an open school.
export async function recordDpaAction({
  tx,
  userId,
  data,
  now,
}: Ctx<DpaFields & { schoolId: string; version: number }>) {
  if (!dpaDateAllowed(data.signedOn, now)) return err('date_in_future')
  return recordDpa(tx, {
    actorUserId: userId,
    schoolId: data.schoolId,
    version: data.version,
    signedOn: data.signedOn,
    agreementVersion: data.agreementVersion,
    signedBy: data.signedBy,
  })
}

// Invites the first faglig leder (spec 0008, AC-7, AC-8; spec 0009, AC-12), by email or with a
// link answered once.
export async function inviteLeaderAction(
  {
    tx,
    userId,
    data,
    now,
  }: Ctx<InviteLeaderForm & { schoolId: string; delivery: DeliveryChoice }>,
  deps: InviteDeps,
) {
  const { delivery, token } = planDelivery(data.delivery, deps)
  const invited = await inviteLeader(tx, {
    actorUserId: userId,
    schoolId: data.schoolId,
    givenName: data.givenName,
    familyName: data.familyName,
    email: data.email,
    delivery,
    expiresAt: inviteExpiresAt(now),
    now,
  })
  if (!invited.ok) return invited
  return ok({
    ...sentAnswer(token, data.email, deps.baseURL),
    keptOldName: invited.value.keptOldName,
  })
}

// "Send på e-post igjen" and "Kopier ny lenke" (spec 0008, AC-9; spec 0009, AC-12).
export async function resendLeaderInviteAction(
  {
    tx,
    userId,
    data,
    now,
  }: Ctx<{ schoolId: string; memberId: string; delivery: DeliveryChoice }>,
  deps: InviteDeps,
) {
  const { delivery, token } = planDelivery(data.delivery, deps)
  const resent = await resendLeaderInvite(tx, {
    actorUserId: userId,
    schoolId: data.schoolId,
    memberId: data.memberId,
    delivery,
    expiresAt: inviteExpiresAt(now),
    now,
  })
  if (!resent.ok) return resent
  return ok(sentAnswer(token, resent.value.email, deps.baseURL))
}

// "Trekk tilbake" (AC-9): the link stops working and the member waits for nobody.
export async function withdrawLeaderInviteAction({
  tx,
  userId,
  data,
  now,
}: Ctx<{ schoolId: string; memberId: string }>) {
  return withdrawLeaderInvite(tx, {
    actorUserId: userId,
    schoolId: data.schoolId,
    memberId: data.memberId,
    now,
  })
}

// A new display name (AC-6), against the row version the page loaded.
export async function renameSchoolAction({
  tx,
  userId,
  data,
}: Ctx<{ schoolId: string; version: number; displayName: string }>) {
  return renameSchool(tx, {
    actorUserId: userId,
    schoolId: data.schoolId,
    version: data.version,
    displayName: data.displayName,
  })
}

// "Sett på pause" and "Gjenoppta" (AC-14).
export function setSchoolStatusAction(to: 'active' | 'suspended') {
  return async ({ tx, userId, data }: Ctx<{ schoolId: string }>) =>
    setSchoolStatus(tx, { actorUserId: userId, schoolId: data.schoolId, to })
}

// "Avslutt skolen" (AC-14): only with the slug typed in full.
export async function closeSchoolAction({
  tx,
  userId,
  data,
  now,
}: Ctx<{ schoolId: string; confirmSlug: string }>) {
  return closeSchool(tx, {
    actorUserId: userId,
    schoolId: data.schoolId,
    confirmSlug: data.confirmSlug,
    now,
  })
}

export type LeaderResetDeps = {
  // Whether this deployment sends email at all; off still resets, with no notice.
  readonly emailEnabled: boolean
  readonly newDeliveryId: () => string
  readonly facts: RequestFacts
  // Better Auth's own reset email, to the leader's own address (spec 0006).
  readonly sendReset: (email: string) => Promise<void>
}

// "Tilbakestill to-trinns" on the school's active faglig leder (spec 0014, AC-12), after support
// checked who the person is by phone. The admin never sees the address the reset goes to. The
// reset email waits for the commit, so it never goes out for a reset that rolled back, nor
// before the password it replaces is gone (issue 164).
export async function resetLeaderTwoFactorAction(
  { tx, userId, data, now, afterCommit }: Ctx<{ schoolId: string }>,
  deps: LeaderResetDeps,
) {
  const reset = await resetLeaderTwoFactor(tx, {
    actorUserId: userId,
    schoolId: data.schoolId,
    now,
    noticeDeliveryId: deps.emailEnabled ? deps.newDeliveryId() : undefined,
    facts: deps.facts,
  })
  if (!reset.ok) return reset
  const { email } = reset.value
  afterCommit(() => deps.sendReset(email))
  return ok()
}
