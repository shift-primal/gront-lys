// Every route the accessibility run visits (spec 0005, AC-13). A new page adds its route here in the same change.
// A `signedIn` route is visited as the worker's faglig leder; `$schoolSlug` becomes their school (spec 0006, AC-16).
// A route with `$reference` opens the worker's case file instead, in that case's school (spec 0007, AC-15).
export const routes = [
  { path: '/logg-inn' },
  { path: '/glemt-passord' },
  { path: '/tilbakestill-passord' },
  { path: '/styleguide' },
  { path: '/velg-skole', signedIn: true },
  { path: '/ingen-skole', signedIn: true },
  { path: '/konto', signedIn: true },
  { path: '/s/$schoolSlug/innboks', signedIn: true },
  { path: '/s/$schoolSlug/meld-avvik', signedIn: true },
  { path: '/s/$schoolSlug/sak/$reference', signedIn: true },
] as const

export type AppRoute = (typeof routes)[number]

export async function routeUrl(
  route: AppRoute,
  leader: { readonly schools: readonly { readonly slug: string }[] },
  caseFile: () => Promise<{
    readonly slug: string
    readonly reference: string
  }>,
): Promise<string> {
  if (route.path.includes('$reference')) {
    const { slug, reference } = await caseFile()
    return route.path
      .replace('$schoolSlug', slug)
      .replace('$reference', reference)
  }
  return route.path.replace('$schoolSlug', leader.schools[0]?.slug ?? '')
}
