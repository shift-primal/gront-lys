# Build from the repo root: docker build -f ops/backup/Dockerfile .
# The nightly backup (spec 0012, AC-27): pg_dump of the database, encrypted with age to a public
# key, uploaded to the Cloudflare R2 backup bucket. Runs as a Railway cron service in production only.
# The same image restores a dump on your own machine (docs/runbooks/backups.md).
FROM node:24-slim AS build
RUN npm install -g pnpm@12.4.1
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch
COPY . .
RUN pnpm install --offline --frozen-lockfile --filter @gront-lys/runtime \
 && pnpm --filter @gront-lys/runtime deploy --prefer-offline --prod /runtime

# rclone's own static build, at a pinned version.
FROM rclone/rclone:1.71 AS rclone

# pg_dump and pg_restore at the major Neon runs; a dump needs a client as new as the server.
FROM postgres:18
# age encrypts, ca-certificates lets libpq check Neon's certificate (sslmode=verify-full) and
# rclone check R2's.
RUN apt-get update \
 && apt-get install -y --no-install-recommends age ca-certificates \
 && rm -rf /var/lib/apt/lists/*
COPY --from=rclone /usr/local/bin/rclone /usr/local/bin/rclone
# Node for varlock and its Bitwarden plugin, as in the web and worker images.
COPY --from=build /usr/local/bin/node /usr/local/bin/node
ENV NODE_ENV=production PATH=/app/node_modules/.bin:$PATH
WORKDIR /app
COPY --from=build --chown=postgres:postgres /runtime/node_modules ./node_modules
COPY --from=build --chown=postgres:postgres /repo/.env.schema /repo/.env.staging /repo/.env.production ./
COPY --chmod=755 ops/backup/backup.sh ops/backup/restore.sh /
COPY ops/backup/counts.sql ops/backup/connection.sh /
USER postgres
# The base image's entrypoint starts a server; this image only runs clients.
ENTRYPOINT []
# Railway's cron runs this and expects it to exit: 0 when the dump is in the bucket.
CMD ["varlock", "run", "--", "/backup.sh"]
