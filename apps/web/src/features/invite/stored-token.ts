import { inviteTokenPattern } from './token-pattern'

// The invite token in the browser (spec 0008, AC-10, AC-12): read from the fragment `#t=`,
// moved into this tab's sessionStorage, and the fragment cleared from the address bar at once.
// It never goes into a URL, a cookie or a log.

const key = 'gl_invite'

function storage(): Storage | undefined {
  try {
    return window.sessionStorage
  } catch {
    return undefined
  }
}

// The token from the fragment if there is one, else the one this tab stored, if it has the
// right shape.
export function takeToken(): string | undefined {
  const fragment = new URLSearchParams(window.location.hash.slice(1)).get('t')
  if (window.location.hash) {
    window.history.replaceState(
      window.history.state,
      '',
      window.location.pathname + window.location.search,
    )
  }
  const store = storage()
  if (fragment) {
    try {
      store?.setItem(key, fragment)
    } catch {
      // Storage full or blocked: the token still works for this page view.
    }
  }
  const token = fragment ?? store?.getItem(key) ?? undefined
  return token && inviteTokenPattern.test(token) ? token : undefined
}

export function forgetToken(): void {
  try {
    storage()?.removeItem(key)
  } catch {
    // Nothing stored, nothing to remove.
  }
}
