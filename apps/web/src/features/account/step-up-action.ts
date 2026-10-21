import { createOTP } from '@better-auth/utils/otp'
import { throttleVerdict, throttleWindowsMs } from '@gront-lys/core/auth'
import { err, ok, type Result } from '@gront-lys/core/result'
import {
  clearThrottle,
  confirmSession,
  countThrottle,
  type RequestFacts,
  recordAccountEvents,
  replaceBackupCodes,
  stepUpSecrets,
} from '@gront-lys/db'
import { getRequest } from '@tanstack/react-start/server'
import { symmetricDecrypt, symmetricEncrypt } from 'better-auth/crypto'
import type { z } from 'zod'
import type { AccountHandlerContext } from '#/features/access/account-fn'
import { requestFacts, sameText } from '#/features/auth/auth'
import { serverContext } from '#/features/auth/server'
import { stepUpThrottleKey } from '#/features/auth/throttle-keys'
import type { stepUpAnswer } from './confirm-step-up'

// Server only: the body of `confirmStepUp`, which integration tests drive through
// `runAccountAction`. "Bekreft at det er deg" (spec 0014, AC-7): the password, or with two
// factor on the six digit code or an unused recovery code. A right answer confirms this session for 10 minutes. Wrong
// answers count only against this session (5 in 15 minutes), never toward the sign in lockout,
// so a stolen session cannot lock the owner out. Better Auth's own verify endpoints are not used:
// they mint a new session.

export type StepUpError =
  | 'wrong_password'
  | 'wrong_code'
  | 'throttled'
  // The answer is not the kind the account needs (a password where a code is due, or none).
  | 'wrong_kind'

export type StepUpDeps = {
  readonly now: Date
  // The `rate_limit` key of this session's count: a keyed hash of the session id.
  readonly throttleKey: (sessionId: string) => string
  readonly verifyPassword: (input: {
    readonly hash: string
    readonly password: string
  }) => Promise<boolean>
  // The Better Auth secret the two factor secret and codes are encrypted with.
  readonly secret: Parameters<typeof symmetricDecrypt>[0]['key']
  readonly facts: RequestFacts
}

export type StepUpAnswer = z.infer<typeof stepUpAnswer>

export async function confirmStepUpAction(
  { tx, userId, sessionId, data }: AccountHandlerContext<StepUpAnswer>,
  deps: StepUpDeps,
): Promise<Result<void, StepUpError>> {
  const secrets = await stepUpSecrets(tx, { userId })
  const wantsCode = secrets.twoFactor !== undefined
  if (wantsCode ? !data.code : !data.password) return err('wrong_kind')

  // Counted before the answer is checked, so parallel answers cannot slip past.
  const key = deps.throttleKey(sessionId)
  const at = deps.now.getTime()
  const counted = await countThrottle(tx, {
    key,
    windowMs: throttleWindowsMs.step_up,
    now: at,
  })
  if (throttleVerdict('step_up', counted, at).refused) return err('throttled')

  const event = { userId, sessionId, ...deps.facts }
  const passed = secrets.twoFactor
    ? await checkCode(tx, userId, secrets.twoFactor, data.code ?? '', deps)
    : secrets.passwordHash !== undefined &&
      (await deps.verifyPassword({
        hash: secrets.passwordHash,
        password: data.password ?? '',
      }))
  if (!passed) {
    await recordAccountEvents(tx, [{ ...event, kind: 'step_up_failed' }])
    return err(wantsCode ? 'wrong_code' : 'wrong_password')
  }
  await confirmSession(tx, { sessionId, at: deps.now })
  await clearThrottle(tx, [key])
  await recordAccountEvents(tx, [
    ...(passed === 'backup_code'
      ? [{ ...event, kind: 'backup_code_used' as const }]
      : []),
    { ...event, kind: 'step_up_confirmed' },
  ])
  return ok()
}

const sixDigits = /^\d{6}$/

// A six digit code is checked against the app's secret (window of one period each way, as at
// sign in); anything else as a recovery code, which is then used up.
async function checkCode(
  tx: AccountHandlerContext<unknown>['tx'],
  userId: string,
  stored: { readonly secret: string; readonly backupCodes: string },
  answer: string,
  deps: StepUpDeps,
): Promise<'totp' | 'backup_code' | false> {
  const code = answer.replace(/\s+/g, '')
  if (sixDigits.test(code)) {
    const secret = await symmetricDecrypt({
      key: deps.secret,
      data: stored.secret,
    })
    const valid = await createOTP(secret, { period: 30, digits: 6 }).verify(
      code,
    )
    return valid ? 'totp' : false
  }
  const codes = parseCodes(
    await symmetricDecrypt({ key: deps.secret, data: stored.backupCodes }),
  )
  // Every stored code, in constant time, so timing tells nothing about a guess (issue 161).
  if (!codes.reduce((found, c) => sameText(c, code) || found, false)) {
    return false
  }
  const next = await symmetricEncrypt({
    key: deps.secret,
    data: JSON.stringify(codes.filter((c) => c !== code)),
  })
  const spent = await replaceBackupCodes(tx, {
    userId,
    read: stored.backupCodes,
    next,
  })
  return spent ? 'backup_code' : false
}

function parseCodes(json: string): readonly string[] {
  try {
    const parsed: unknown = JSON.parse(json)
    return Array.isArray(parsed)
      ? parsed.filter((c): c is string => typeof c === 'string')
      : []
  } catch {
    return []
  }
}

// What the body needs from the server context and the request.
export async function stepUpDeps(): Promise<StepUpDeps> {
  const { env, auth } = serverContext()
  const context = await auth.$context
  return {
    now: new Date(),
    throttleKey: stepUpThrottleKey(env.BETTER_AUTH_SECRET),
    verifyPassword: (input) => context.password.verify(input),
    secret: context.secretConfig,
    facts: requestFacts(getRequest(), undefined),
  }
}
