// Every route the accessibility run visits (spec 0005, AC-13). A new page adds its route here in the same change.
// A `signedIn` route is visited as the worker's faglig leder; `$schoolSlug` becomes their school (spec 0006, AC-16).
// A route with `$reference` opens the worker's case file instead, in that case's school (spec 0007, AC-15).
// A `withCase` route opens in that case's school too, so its list has a row (spec 0018, AC-13).
// `$memberId` becomes the leader's own member id, so a teacher card opens on their own card.
// An `admin` route is visited as the worker's system admin; `$schoolId` becomes the leader's first school (spec 0008).
export const routes = [
  { path: '/' },
  { path: '/personvern' },
  { path: '/vilkar' },
  { path: '/databehandleravtale' },
  { path: '/logg-inn' },
  { path: '/glemt-passord' },
  { path: '/tilbakestill-passord' },
  { path: '/invitasjon' },
  { path: '/bekreft-epost' },
  { path: '/styleguide' },
  { path: '/velg-skole', signedIn: true },
  { path: '/ingen-skole', signedIn: true },
  { path: '/konto', signedIn: true },
  { path: '/konto/to-trinn', signedIn: true },
  { path: '/s/$schoolSlug/i-dag', signedIn: true },
  { path: '/s/$schoolSlug/saker', signedIn: true },
  { path: '/s/$schoolSlug/meny', signedIn: true },
  { path: '/s/$schoolSlug/avvik', signedIn: true, withCase: true },
  { path: '/s/$schoolSlug/meld-avvik', signedIn: true },
  { path: '/s/$schoolSlug/tiltak', signedIn: true },
  { path: '/s/$schoolSlug/tiltak/ny', signedIn: true },
  { path: '/s/$schoolSlug/moter', signedIn: true },
  { path: '/s/$schoolSlug/moter/ny', signedIn: true },
  { path: '/s/$schoolSlug/tea-avvik', signedIn: true },
  { path: '/s/$schoolSlug/tea-avvik/ny', signedIn: true },
  { path: '/s/$schoolSlug/hospitering', signedIn: true },
  { path: '/s/$schoolSlug/hospitering/ny', signedIn: true },
  { path: '/s/$schoolSlug/personer', signedIn: true },
  { path: '/s/$schoolSlug/skole', signedIn: true },
  { path: '/s/$schoolSlug/arsplan', signedIn: true },
  { path: '/s/$schoolSlug/laerere', signedIn: true },
  { path: '/s/$schoolSlug/laerere/godkjenninger', signedIn: true },
  { path: '/s/$schoolSlug/laerere/klasser', signedIn: true },
  { path: '/s/$schoolSlug/laerere/$memberId', signedIn: true },
  { path: '/s/$schoolSlug/mitt-laererkort', signedIn: true },
  { path: '/s/$schoolSlug/logg', signedIn: true },
  { path: '/s/$schoolSlug/sak/$reference', signedIn: true },
  { path: '/admin', admin: true },
  { path: '/admin/skoler/ny', admin: true },
  { path: '/admin/skoler/$schoolId', admin: true },
] as const

export type AppRoute = (typeof routes)[number]

export async function routeUrl(
  route: AppRoute,
  leader: {
    readonly schools: readonly { readonly id: string; readonly slug: string }[]
    readonly memberId: string
  },
  caseFile: () => Promise<{
    readonly slug: string
    readonly reference: string
  }>,
): Promise<string> {
  if ('withCase' in route) {
    const { slug } = await caseFile()
    return route.path.replace('$schoolSlug', slug)
  }
  if (route.path.includes('$reference')) {
    const { slug, reference } = await caseFile()
    return route.path
      .replace('$schoolSlug', slug)
      .replace('$reference', reference)
  }
  return route.path
    .replace('$schoolSlug', leader.schools[0]?.slug ?? '')
    .replace('$schoolId', leader.schools[0]?.id ?? '')
    .replace('$memberId', leader.memberId)
}
