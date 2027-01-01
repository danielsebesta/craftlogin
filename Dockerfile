# syntax=docker/dockerfile:1.7

# Build stages use the same Debian release as the distroless runtime so native
# modules and Prisma engines are built against the glibc and OpenSSL they run on.
FROM node:25-trixie-slim AS base
RUN apt-get update \
    && apt-get install -y --no-install-recommends openssl \
    && rm -rf /var/lib/apt/lists/*

FROM base AS dependencies
WORKDIR /app

COPY package.json package-lock.json prisma.config.ts ./
COPY prisma ./prisma
RUN npm ci

FROM dependencies AS build
COPY tsconfig.json tsconfig.build.json ./
COPY src ./src
RUN npm run build

FROM build AS production-dependencies
RUN npm prune --omit=dev && npm cache clean --force

# Distroless ships Node.js and its shared libraries only: no shell, package
# manager, or unrelated OS packages to carry vulnerabilities.
FROM gcr.io/distroless/nodejs24-debian13:nonroot AS runtime
ENV NODE_ENV=production \
    NODE_OPTIONS=--enable-source-maps
WORKDIR /app

COPY --from=production-dependencies --chown=nonroot:nonroot /app/node_modules ./node_modules
COPY --from=build --chown=nonroot:nonroot /app/dist ./dist
COPY --chown=nonroot:nonroot package.json package-lock.json prisma.config.ts ./
COPY --chown=nonroot:nonroot prisma ./prisma
COPY --chown=nonroot:nonroot public ./public
COPY --chown=nonroot:nonroot llms.txt llms-full.txt openapi.yaml docker-entrypoint.mjs ./

USER nonroot
EXPOSE 3000 25565

ENTRYPOINT ["/nodejs/bin/node", "docker-entrypoint.mjs"]
CMD ["dist/main.js"]
