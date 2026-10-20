import { m } from '@gront-lys/i18n/messages'
import { isIndexable, type PublicPath } from './pages'
import { siteOrigin } from './site-origin'

export const socialCard = { path: '/social-card.png', width: 1200, height: 630 }

// A public page's `head` (spec 0027, AC-8, AC-9): its title, description, canonical link and
// social card. `robots` overrides the root route's `noindex` only for an indexable page, since
// TanStack keeps the deepest route's tag per name.
export function publicHead({
  path,
  title,
  description,
  environment,
}: {
  readonly path: PublicPath
  readonly title: string
  readonly description: string
  readonly environment: string
}) {
  const origin = siteOrigin()
  const url = `${origin}${path}`
  return {
    meta: [
      { title },
      { name: 'description', content: description },
      ...(isIndexable(path, environment)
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
