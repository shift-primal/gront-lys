// Reset tokens and other `token` query values never reach a log line or Sentry (spec 0006),
// nor does an invite link's `#t=` fragment (spec 0008), should a URL with it ever be recorded.
const tokenParam = /([?&]token=)[^&#\s"']*/gi
const inviteFragment = /(#t=)[^&\s"']*/g
// A failed Drizzle query writes its parameter values (row data, such as an elevnummer or a
// description) into its message and stack after `params: `, up to the first stack frame (#124).
const queryParams = /(\nparams: )[\s\S]*?(?=\n {4}at |\ncaused by: |$)/g

export function scrubText(text: string): string {
  return text
    .replace(tokenParam, '$1[redacted]')
    .replace(inviteFragment, '$1[redacted]')
    .replace(queryParams, '$1[redacted]')
}

// A field whose name says it holds a secret is redacted whole, at any depth: a password, a
// token or secret of any kind, a cookie or an authorization header (issue 164).
const secretKey = /password|token|secret|cookie|authorization/i

// Every string in a plain object or array, scrubbed, and every secret field redacted, at any
// depth; anything else is left as it is. An object met again inside itself is `[circular]`, so a
// cycle never overflows the stack (issue 164).
export function scrubDeep<T>(value: T): T {
  return scrubWithin(value, new WeakSet()) as T
}

function scrubWithin(value: unknown, seen: WeakSet<object>): unknown {
  if (typeof value === 'string') return scrubText(value)
  const plain =
    Array.isArray(value) ||
    (value !== null &&
      typeof value === 'object' &&
      value.constructor === Object)
  if (!plain) return value
  if (seen.has(value)) return '[circular]'
  seen.add(value)
  const scrubbed = Array.isArray(value)
    ? value.map((v) => scrubWithin(v, seen))
    : Object.fromEntries(
        Object.entries(value).map(([k, v]) => [
          k,
          secretKey.test(k) && v !== undefined && v !== null
            ? '[redacted]'
            : scrubWithin(v, seen),
        ]),
      )
  seen.delete(value)
  return scrubbed
}
