FROM node:22-bookworm AS builder

WORKDIR /app
RUN corepack enable && corepack prepare pnpm@11.21.0 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/frontend/package.json packages/frontend/package.json
COPY packages/virtuoso-adapter/package.json packages/virtuoso-adapter/package.json
RUN pnpm install --frozen-lockfile --filter rdf-workbench

COPY packages/virtuoso-adapter/src packages/virtuoso-adapter/src
COPY packages/frontend packages/frontend
ENV NEXT_TELEMETRY_DISABLED=1
RUN pnpm --filter rdf-workbench build

FROM node:22-bookworm-slim AS runner

WORKDIR /app
RUN addgroup --system --gid 1001 nodejs && \
    adduser --system --uid 1001 nextjs && \
    mkdir -p /app/uploads /data && \
    chown -R nextjs:nodejs /app/uploads /data

COPY --from=builder --chown=nextjs:nodejs /app/packages/frontend/.next/standalone ./
COPY --from=builder --chown=nextjs:nodejs /app/packages/frontend/.next/static ./packages/frontend/.next/static

USER nextjs
EXPOSE 3000
ENV HOSTNAME=0.0.0.0
ENV PORT=3000
ENV NEXT_TELEMETRY_DISABLED=1

CMD ["node", "packages/frontend/server.js"]
