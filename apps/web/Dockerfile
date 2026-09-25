# Build from the repo root: docker build -f apps/web/Dockerfile .
FROM node:24-slim AS build
RUN npm install -g pnpm@12.4.1
WORKDIR /repo
COPY pnpm-lock.yaml pnpm-workspace.yaml ./
RUN pnpm fetch
COPY . .
# Vite bakes this into the browser bundle at build time.
ARG VITE_SENTRY_DSN
ARG GIT_SHA
ENV VITE_SENTRY_DSN=$VITE_SENTRY_DSN VITE_SENTRY_RELEASE=$GIT_SHA
RUN pnpm install --offline --frozen-lockfile --filter web... \
 && pnpm i18n:compile \
 && pnpm --filter web build

FROM node:24-slim
ARG GIT_SHA
# The Sentry SDK reads SENTRY_RELEASE on its own.
ENV NODE_ENV=production PORT=3000 SENTRY_RELEASE=$GIT_SHA
WORKDIR /app
COPY --from=build --chown=node:node /repo/apps/web/.output ./.output
USER node
EXPOSE 3000
HEALTHCHECK --interval=30s --timeout=5s --start-period=20s \
  CMD node -e "fetch('http://localhost:'+process.env.PORT+'/api/health').then(r=>process.exit(r.ok?0:1),()=>process.exit(1))"
CMD ["node", "--enable-source-maps", ".output/server/index.mjs"]
