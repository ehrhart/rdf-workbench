FROM node:22-bookworm

WORKDIR /app
RUN corepack enable && corepack prepare pnpm@11.21.0 --activate

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/frontend/package.json packages/frontend/package.json
COPY packages/virtuoso-adapter/package.json packages/virtuoso-adapter/package.json
RUN pnpm install --frozen-lockfile --filter rdf-workbench

COPY packages/virtuoso-adapter/src packages/virtuoso-adapter/src
COPY packages/frontend packages/frontend
ENV NEXT_TELEMETRY_DISABLED=1
CMD ["pnpm", "--filter", "rdf-workbench", "dev"]
