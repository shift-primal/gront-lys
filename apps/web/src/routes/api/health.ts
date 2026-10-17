import { createFileRoute } from '@tanstack/react-router'

// `commit` is the deployed commit on Railway, so the staging smoke run can wait for the new build.
export const Route = createFileRoute('/api/health')({
  server: {
    handlers: {
      GET: () =>
        Response.json(
          {
            status: 'ok',
            commit: process.env.RAILWAY_GIT_COMMIT_SHA || undefined,
          },
          { headers: { 'cache-control': 'no-store' } },
        ),
    },
  },
})
