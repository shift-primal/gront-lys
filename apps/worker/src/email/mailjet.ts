// A CommonJS bundle: only its default export (the client class) exists at run time.
import Mailjet, { type SendEmailV3_1 } from 'node-mailjet'
import {
  type EmailTransport,
  RejectedSendError,
  RetryableSendError,
} from './transport.ts'

// Message error codes that mean a rate or daily cap, so a later attempt may pass (AC-5). Mailjet's
// Send API v3.1 documents none today: its limits answer HTTP 429 (docs/runbooks/email-mailjet.md).
// Add a code here if Mailjet starts sending one.
export const retryableMessageCodes: readonly string[] = []

// What `node-mailjet` throws on an answer that is not 2xx: `statusCode` is null when no answer
// came at all (network, timeout). Its message can hold Mailjet's own text, so it is never kept.
type MailjetFailure = {
  readonly statusCode?: number | null
  readonly response?: { readonly data?: unknown } | null
}

type SendBody = {
  readonly Messages?: readonly {
    readonly Status?: string
    readonly Errors?: readonly { readonly ErrorCode?: string }[]
    readonly To?: readonly { readonly MessageID?: unknown }[]
  }[]
}

// `mailjet` (AC-4): one message per call through Send API v3.1, from EMAIL_FROM, no Reply-To,
// open and click tracking off on the message (Mailjet never rewrites our links), and the
// delivery id as `CustomID` so events find their row. Accepted only on a 2xx whose message
// `Status` is `success`. Every other outcome becomes our own error with codes only.
export function mailjetTransport(input: {
  readonly apiKey: string
  readonly apiSecret: string
  readonly from: { readonly name: string; readonly email: string }
  readonly timeoutMs?: number
  // Tests pass a stub of `post('send', { version: 'v3.1' }).request(body)`.
  readonly request?: (body: SendEmailV3_1.Body) => Promise<{ body: unknown }>
}): EmailTransport {
  const request =
    input.request ??
    (() => {
      const client = new Mailjet({
        apiKey: input.apiKey,
        apiSecret: input.apiSecret,
        options: { timeout: input.timeoutMs ?? 10_000 },
      })
      return (body: SendEmailV3_1.Body) =>
        client.post('send', { version: 'v3.1' }).request(body)
    })()

  return {
    kind: 'sending',
    async send(message) {
      let answer: { body: unknown }
      try {
        answer = await request({
          Messages: [
            {
              From: { Email: input.from.email, Name: input.from.name },
              To: [{ Email: message.to }],
              Subject: message.subject,
              TextPart: message.text,
              HTMLPart: message.html,
              CustomID: message.deliveryId,
              TrackOpens: 'disabled' as SendEmailV3_1.TrackOpens,
              TrackClicks: 'disabled' as SendEmailV3_1.TrackClicks,
            },
          ],
        })
      } catch (error) {
        throw classify(error as MailjetFailure)
      }
      const [sent] = (answer.body as SendBody).Messages ?? []
      if (sent?.Status !== 'success') throw refusal(codesOf(sent?.Errors))
      const id = sent.To?.[0]?.MessageID
      // A number in JSON (parsed as a big number); `MessageUUID` is not used.
      if (id === undefined || id === null) {
        throw new RejectedSendError(['no_message_id'])
      }
      return { kind: 'sent', providerMessageId: String(id) }
    },
  }
}

function codesOf(
  errors: readonly { readonly ErrorCode?: string }[] | undefined,
): string[] {
  return (errors ?? [])
    .map((e) => e.ErrorCode)
    .filter((code): code is string => typeof code === 'string')
}

function refusal(codes: readonly string[]): Error {
  return codes.some((code) => retryableMessageCodes.includes(code))
    ? new RetryableSendError(codes.join(','))
    : new RejectedSendError(codes.length > 0 ? codes : ['unknown'])
}

// No answer, a 429 or a 5xx: try again. Any other status is a refusal, with the message codes
// from the body when Mailjet sent some.
function classify(error: MailjetFailure): Error {
  const status = error.statusCode
  if (status === undefined || status === null) {
    return new RetryableSendError('no_answer')
  }
  if (status === 429 || status >= 500) {
    return new RetryableSendError(`http_${status}`)
  }
  const [sent] = (error.response?.data as SendBody | undefined)?.Messages ?? []
  const codes = codesOf(sent?.Errors)
  if (codes.length > 0) return refusal(codes)
  return new RejectedSendError([`http_${status}`])
}
