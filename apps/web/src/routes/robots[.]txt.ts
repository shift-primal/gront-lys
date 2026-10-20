import { createFileRoute } from '@tanstack/react-router'
import { robotsTxt } from '#/features/public/pages'
import { appOrigin } from '#/features/shell/client-config'

// `/robots.txt` (spec 0027, AC-8): crawlers in production only, pointed at the sitemap.
export const Route = createFileRoute('/robots.txt')({
  server: {
    handlers: {
      GET: () =>
        new Response(
          robotsTxt(process.env.APP_ENV ?? 'development', appOrigin() ?? ''),
          {
            headers: {
              'content-type': 'text/plain; charset=utf-8',
              'cache-control': 'public, max-age=3600',
            },
          },
        ),
    },
  },
})
