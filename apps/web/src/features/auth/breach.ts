import { createHash } from 'node:crypto'

export type BreachAnswer = 'breached' | 'clean' | 'unknown'

const rangeApi = 'https://api.pwnedpasswords.com/range/'

// Have I Been Pwned's k-anonymity range API (spec 0006, AC-8): only the first 5 hex characters
// of the password's SHA-1 leave the server, padded so the answer's size says nothing. No answer
// within 3 seconds, or any error, is `unknown`: the caller accepts the password and warns.
export async function checkBreached(
  password: string,
  options: {
    readonly fetch?: typeof fetch
    readonly timeoutMs?: number
  } = {},
): Promise<BreachAnswer> {
  const hash = createHash('sha1').update(password).digest('hex').toUpperCase()
  const prefix = hash.slice(0, 5)
  const suffix = hash.slice(5)
  try {
    const response = await (options.fetch ?? fetch)(`${rangeApi}${prefix}`, {
      headers: { 'Add-Padding': 'true' },
      signal: AbortSignal.timeout(options.timeoutMs ?? 3000),
    })
    if (!response.ok) return 'unknown'
    const body = await response.text()
    for (const line of body.split('\n')) {
      const [candidate, count] = line.trim().split(':')
      // Padding rows carry a count of 0.
      if (candidate === suffix && Number(count) > 0) return 'breached'
    }
    return 'clean'
  } catch {
    return 'unknown'
  }
}
