// Every route the accessibility run visits (spec 0005, AC-13). A new page adds its route here in the same change.
// A `signedIn` route is visited as the worker's faglig leder; `$schoolSlug` becomes their school (spec 0006, AC-16).
export const routes = [
  { path: '/logg-inn' },
  { path: '/glemt-passord' },
  { path: '/tilbakestill-passord' },
  { path: '/styleguide' },
  { path: '/velg-skole', signedIn: true },
  { path: '/ingen-skole', signedIn: true },
  { path: '/konto', signedIn: true },
  { path: '/s/$schoolSlug', signedIn: true },
  { path: '/s/$schoolSlug/innboks', signedIn: true },
  { path: '/s/$schoolSlug/meld-avvik', signedIn: true },
] as const

export type AppRoute = (typeof routes)[number]

export function routeUrl(
  route: AppRoute,
  leader: { readonly schools: readonly { readonly slug: string }[] },
): string {
  return route.path.replace('$schoolSlug', leader.schools[0]?.slug ?? '')
}
