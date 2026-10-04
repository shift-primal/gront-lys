// Reset tokens and other `token` query values never reach a log line or Sentry (spec 0006),
// nor does an invite link's `#t=` fragment (spec 0008), should a URL with it ever be recorded.
const tokenParam = /([?&]token=)[^&#\s"']*/gi
const inviteFragment = /(#t=)[^&\s"']*/g

export function scrubTokens(text: string): string {
  return text
    .replace(tokenParam, '$1[redacted]')
    .replace(inviteFragment, '$1[redacted]')
}

// Every string in a plain object or array, scrubbed; anything else is left as it is.
export function scrubDeep<T>(value: T): T {
  if (typeof value === 'string') return scrubTokens(value) as T
  if (Array.isArray(value)) return value.map(scrubDeep) as T
  if (value && typeof value === 'object' && value.constructor === Object) {
    return Object.fromEntries(
      Object.entries(value).map(([k, v]) => [k, scrubDeep(v)]),
    ) as T
  }
  return value
}
