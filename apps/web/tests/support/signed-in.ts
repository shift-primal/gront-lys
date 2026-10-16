import type { SignedIn } from '#/features/access/account-fn'

// The session a test signs in with. Step up (spec 0014, AC-7) reads `session.confirmed_at` by
// this id; a test that runs a step up action passes a real session id.
export function signedInAs(
  userId: string | undefined,
  sessionId = '00000000-0000-4000-8000-000000000000',
): SignedIn | undefined {
  return userId === undefined ? undefined : { userId, sessionId }
}
