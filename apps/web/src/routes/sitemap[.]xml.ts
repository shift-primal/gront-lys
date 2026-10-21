import { createFileRoute } from '@tanstack/react-router'
import { indexablePaths, sitemapXml } from '#/features/public/pages'
import { appOrigin } from '#/features/shell/client-config'

// `/sitemap.xml` (spec 0027, AC-8): the indexable public pages, nothing else.
export const Route = createFileRoute('/sitemap.xml')({
  server: {
    handlers: {
      GET: () =>
        new Response(
          sitemapXml(
            appOrigin() ?? '',
            indexablePaths(process.env.APP_ENV ?? 'development'),
          ),
          {
            headers: {
              'content-type': 'application/xml; charset=utf-8',
              'cache-control': 'public, max-age=3600',
            },
          },
        ),
    },
  },
})
