import { operator } from './operator'

// The public pages: the only ones a search engine may index (spec 0027, AC-8). Every other
// page keeps the root route's `noindex`, so a new app page is never indexable by accident.
export const publicPages = [
  { path: '/', legal: false },
  { path: '/personvern', legal: true },
  { path: '/vilkar', legal: true },
  { path: '/databehandleravtale', legal: true },
] as const

export type PublicPath = (typeof publicPages)[number]['path']

// `draft` until the lawyer's answers are in (issue 120): the legal pages show the draft notice and
// stay out of the index and the sitemap. Flip to `final` with the finished text.
export const legalText: 'draft' | 'final' = 'draft'

// The date the legal text last changed, as shown on the pages ("20.10.2026"), set with the final text.
export const legalUpdatedOn: string | undefined = undefined

// The agreement's version, the same text the admin records as `dpa_version` (spec 0008).
export const dpaVersion: string | undefined = undefined

type Readiness = {
  readonly text: 'draft' | 'final'
  // The landing page names the contact email; without it the page shows a "Mangler" box.
  readonly contact: boolean
}

const current: Readiness = {
  text: legalText,
  contact: operator.email !== undefined,
}

export function isIndexable(
  path: PublicPath,
  environment: string,
  ready: Readiness = current,
): boolean {
  if (environment !== 'production') return false
  const page = publicPages.find((p) => p.path === path)
  if (page === undefined) return false
  return page.legal ? ready.text === 'final' : ready.contact
}

export function indexablePaths(
  environment: string,
  ready: Readiness = current,
): readonly PublicPath[] {
  return publicPages
    .map((p) => p.path)
    .filter((path) => isIndexable(path, environment, ready))
}

// Production lets crawlers in everywhere but the API and names the sitemap; staging and local
// dev turn them away. The `noindex` tag, not this file, keeps app pages out of the index.
export function robotsTxt(environment: string, origin: string): string {
  if (environment !== 'production') return 'User-agent: *\nDisallow: /\n'
  return `User-agent: *\nAllow: /\nDisallow: /api/\n\nSitemap: ${origin}/sitemap.xml\n`
}

export function sitemapXml(
  origin: string,
  paths: readonly PublicPath[],
): string {
  const urls = paths
    .map((path) => `  <url><loc>${escapeXml(`${origin}${path}`)}</loc></url>`)
    .join('\n')
  return `<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n${urls}${urls ? '\n' : ''}</urlset>\n`
}

function escapeXml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
}
