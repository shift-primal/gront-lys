import { createFileRoute } from '@tanstack/react-router'
import { publicEnv } from '#/features/shell/public-env'

// `commit` is the deployed commit on Railway, so the staging smoke run can wait for the new build.
export const Route = createFileRoute('/api/health')({
  server: {
    handlers: {
      GET: () =>
        Response.json(
          {
            status: 'ok',
            commit: publicEnv().RAILWAY_GIT_COMMIT_SHA,
          },
          { headers: { 'cache-control': 'no-store' } },
        ),
    },
  },
})
