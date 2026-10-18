import { safeReturnPath } from '@gront-lys/core/auth'
import type { LandingTarget } from '@gront-lys/core/tenancy'
import { redirect } from '@tanstack/react-router'
import { accountLanding } from '#/features/account/landing'

// `safeReturnPath` keeps only a same origin path and query, so any fixed base works for parsing;
// the result never carries a host.
const parseBase = 'https://gront-lys.invalid'

export function landingHref(target: LandingTarget): string {
  // Straight to Innboks, the school's first page (spec 0007, AC-8), so landing skips a redirect.
  if (target.kind === 'school') return `/s/${target.slug}/innboks`
  if (target.kind === 'admin') return '/admin'
  if (target.kind === 'two_factor_setup') return '/konto/to-trinn'
  return target.kind === 'picker' ? '/velg-skole' : '/ingen-skole'
}

export function returnPath(til: string | undefined): string | undefined {
  return safeReturnPath(til, parseBase)
}

// Every page that is not public resolves the session on the server before it renders; signed
// out goes to /logg-inn with the page to come back to (spec 0006, AC-5).
export async function requireAccount(location: {
  readonly href: string
}): Promise<LandingTarget> {
  const landing = await accountLanding({ data: {} })
  if (!landing.ok) {
    throw redirect({ to: '/logg-inn', search: { til: location.href } })
  }
  return landing.value
}

// Where a page goes when an account server function refuses its loader: an account that still
// owes two factor setup to that page (sign in would send it straight back, a redirect loop),
// anything else to sign in with the page to come back to.
export function refusedRedirect(
  error: string,
  location: { readonly href: string },
): never {
  if (error === 'two_factor_setup_required') {
    throw redirect({ to: '/konto/to-trinn' })
  }
  throw redirect({ to: '/logg-inn', search: { til: location.href } })
}
