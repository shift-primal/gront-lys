import { randomUUID } from 'node:crypto'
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
  inviteLink,
  inviteTokenHash,
  type LeaderDelivery,
  listSchoolsForAdmin,
  newInviteToken,
  readSchoolForAdmin,
  recordDpa,
  renameSchool,
  resendLeaderInvite,
  setSchoolStatus,
  withdrawLeaderInvite,
} from '@gront-lys/db'
import type { PlatformHandlerContext } from '#/features/access/platform-fn'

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

// How the admin sends an invite (spec 0009, AC-12): by email, the main way, or a link to copy.
export type DeliveryChoice = 'email' | 'link'

type InviteDeps = {
  readonly baseURL: string
  readonly newToken?: () => string
  readonly newId?: () => string
}

// The token for a copied link, or the delivery id for an email (the worker makes that email's
// token when it sends). An email also gets a throwaway hash that keeps a new invite live until
// then; its token is dropped at once and never shown.
function planDelivery(
  choice: DeliveryChoice,
  deps: InviteDeps,
): { readonly delivery: LeaderDelivery; readonly token?: string } {
  const newToken = deps.newToken ?? newInviteToken
  if (choice === 'email') {
    return {
      delivery: {
        kind: 'email',
        deliveryId: (deps.newId ?? randomUUID)(),
        placeholderHash: inviteTokenHash(newInviteToken()),
      },
    }
  }
  const token = newToken()
  return {
    delivery: { kind: 'link', tokenHash: inviteTokenHash(token) },
    token,
  }
}

// The answer once: the link to copy, or where the email went. A raw token is in this answer
// only, for a copied link: never stored, logged or queued.
function sentAnswer(
  token: string | undefined,
  email: string,
  baseURL: string,
):
  | { readonly kind: 'link'; readonly link: string }
  | {
      readonly kind: 'emailed'
      readonly email: string
    } {
  return token === undefined
    ? { kind: 'emailed', email }
    : { kind: 'link', link: inviteLink(baseURL, token) }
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
