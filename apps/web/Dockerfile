# Build from the repo root: docker build -f apps/web/Dockerfile .
# No build arguments and no secrets: the image is the same for every environment and learns
# which one it is from APP_ENV when it starts (spec 0012, AC-8).
FROM node:24-slim AS build
RUN npm install -g pnpm@12.4.1
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch
COPY . .
RUN pnpm install --offline --frozen-lockfile --filter web... --filter @gront-lys/runtime \
 && pnpm i18n:compile \
 && pnpm --filter web build \
 && pnpm --filter @gront-lys/runtime deploy --prefer-offline --prod /runtime

FROM node:24-slim
ENV NODE_ENV=production PATH=/app/node_modules/.bin:$PATH
WORKDIR /app
# varlock and its Bitwarden plugin, then the env files varlock reads from /app. Development's
# file stays out, so a service with no APP_ENV fails on its missing values (AC-7a).
COPY --from=build --chown=node:node /runtime/node_modules ./node_modules
COPY --from=build --chown=node:node /repo/.env.schema /repo/.env.staging /repo/.env.production ./
COPY --from=build --chown=node:node /repo/apps/web/.output ./.output
# db-setup (Railway's pre deploy), seed and admin-create, with the migrations db-setup applies.
COPY --from=build --chown=node:node /repo/apps/web/bin ./bin
COPY --from=build --chown=node:node /repo/packages/db/migrations ./migrations
USER node
# Railway sets PORT and runs the health check (set on the Railway service, docs/runbooks/bootstrap-environment.md). varlock passes SIGTERM on.
CMD ["varlock", "run", "--", "node", "--enable-source-maps", ".output/server/index.mjs"]
