# Build from the repo root: docker build -f apps/worker/Dockerfile .
FROM node:24-slim AS build
RUN npm install -g pnpm@12.4.1
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch
COPY . .
RUN pnpm install --offline --frozen-lockfile --filter worker... \
 && pnpm --filter @gront-lys/i18n compile \
 && pnpm --filter worker build

FROM node:24-slim
ARG GIT_SHA
# The Sentry SDK reads SENTRY_RELEASE on its own.
ENV NODE_ENV=production SENTRY_RELEASE=$GIT_SHA
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/worker/dist ./dist
USER node
CMD ["node", "--enable-source-maps", "dist/index.js"]
