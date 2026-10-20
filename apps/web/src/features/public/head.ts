import { m } from '@gront-lys/i18n/messages'
import type { ClientConfig } from '#/features/shell/client-config'
import { pageHead } from '#/features/shell/page-head'
import { isIndexable, type PublicPath } from './pages'

export const socialCard = { path: '/social-card.png', width: 1200, height: 630 }

// A public page's `head` (spec 0027, AC-8, AC-9): `pageHead`'s title, a description, the
// canonical link and the social card. `robots` overrides the root route's `noindex` only for
// an indexable page, since TanStack keeps the deepest route's tag per name. The origin comes
// from the client config, so the server and the browser write the same absolute URLs.
export function publicHead({
  path,
  page,
  description,
  config,
}: {
  readonly path: PublicPath
  readonly page: string
  readonly description: string
  readonly config: Pick<ClientConfig, 'environment' | 'origin'>
}) {
  const origin = config.origin ?? ''
  const url = `${origin}${path}`
  const { meta } = pageHead(page)
  const title = m.page_title({ page })
  return {
    meta: [
      ...meta,
      { name: 'description', content: description },
      ...(isIndexable(path, config.environment)
        ? [{ name: 'robots', content: 'index, follow' }]
        : []),
      { property: 'og:type', content: 'website' },
      { property: 'og:site_name', content: m.app_name() },
      { property: 'og:locale', content: 'nb_NO' },
      { property: 'og:title', content: title },
      { property: 'og:description', content: description },
      { property: 'og:url', content: url },
      { property: 'og:image', content: `${origin}${socialCard.path}` },
      { property: 'og:image:width', content: String(socialCard.width) },
      { property: 'og:image:height', content: String(socialCard.height) },
      { property: 'og:image:alt', content: m.public_social_card_alt() },
      { name: 'twitter:card', content: 'summary_large_image' },
    ],
    links: [{ rel: 'canonical', href: url }],
  }
}
