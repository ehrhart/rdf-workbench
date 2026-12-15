FROM node:22-bookworm

WORKDIR /app

RUN apt-get update && apt-get install -y \
    libiodbc2 \
    libvirtodbc0 \
    unixodbc \
    unixodbc-dev \
    && apt-get clean \
    && rm -rf /var/lib/apt/lists/*

RUN set -e; \
    DRIVER_X86="/usr/lib/x86_64-linux-gnu/odbc/virtodbc.so"; \
    DRIVER_ARM="/usr/lib/aarch64-linux-gnu/odbc/virtodbc.so"; \
    TARGET="/usr/lib/odbc/virtodbc.so"; \
    mkdir -p /usr/lib/odbc; \
    if [ -f "$DRIVER_X86" ]; then \
        ln -s "$DRIVER_X86" "$TARGET"; \
        echo "Linked x86_64 Virtuoso driver -> $TARGET"; \
    elif [ -f "$DRIVER_ARM" ]; then \
        ln -s "$DRIVER_ARM" "$TARGET"; \
        echo "Linked ARM64 Virtuoso driver -> $TARGET"; \
    else \
        echo "Error: Virtuoso ODBC driver not found on either architecture"; \
        find / -name "virtodbc*.so"; \
        exit 1; \
    fi

COPY package.json pnpm-lock.yaml pnpm-workspace.yaml ./
COPY packages/frontend/package.json packages/frontend/package.json
COPY packages/virtuoso-adapter/package.json packages/virtuoso-adapter/package.json

RUN corepack enable && corepack prepare pnpm@11.21.0 --activate && \
    pnpm install --frozen-lockfile --filter virtuoso-adapter

COPY packages/virtuoso-adapter packages/virtuoso-adapter

RUN pnpm --filter virtuoso-adapter build

RUN groupadd --system --gid 1001 nodejs && \
    useradd --system --uid 1001 --gid nodejs workbench && \
    chown -R workbench:nodejs /app

WORKDIR /app/packages/virtuoso-adapter

USER workbench

EXPOSE 50118

ENV NODE_ENV=production

CMD ["node", "dist/server.js"]
