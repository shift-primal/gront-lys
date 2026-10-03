const signInPath = '/logg-inn'

// WHATWG URL is a global in every runtime the app runs in; core's lib leaves out DOM and Node,
// so this names only the part safeReturnPath reads.
type ParsedUrl = {
  readonly origin: string
  readonly pathname: string
  readonly search: string
}
const Url = (
  globalThis as unknown as {
    readonly URL: new (input: string, base: string) => ParsedUrl
  }
).URL

// Anything below a space (control characters, tab, newline) and DEL.
function hasControlCharacter(text: string): boolean {
  for (let i = 0; i < text.length; i++) {
    const code = text.charCodeAt(i)
    if (code < 0x20 || code === 0x7f) return true
  }
  return false
}

// The `til` path after sign in, or undefined when it is not safe (spec 0006, AC-5). Only
// `pathname + search` of a same origin path survives; a hash or anything else is dropped.
export function safeReturnPath(
  til: string | undefined,
  origin: string,
): string | undefined {
  if (!til?.startsWith('/') || til.startsWith('//')) return undefined
  if (til.includes('\\') || hasControlCharacter(til)) return undefined
  let url: ParsedUrl
  try {
    url = new Url(til, origin)
  } catch {
    return undefined
  }
  if (url.origin !== new Url(origin, origin).origin) return undefined
  if (url.pathname === signInPath || url.pathname.startsWith(`${signInPath}/`))
    return undefined
  return url.pathname + url.search
}
