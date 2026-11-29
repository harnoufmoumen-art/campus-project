# Build context: repository root  (docker compose --profile full up --build, or Render)
# Light Node image (no Chromium): PDF export needs PLAYWRIGHT_CHROMIUM_PATH and is unavailable here.
FROM node:22-bookworm-slim AS build
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
WORKDIR /repo
# Every workspace package.json is needed so `npm ci` matches the lockfile.
COPY package.json package-lock.json turbo.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/api ./apps/api
COPY apps/web/package.json ./apps/web/package.json
COPY apps/mobile/package.json ./apps/mobile/package.json
RUN npm ci --include=dev
RUN npx turbo run build --filter=@campus/api...

FROM node:22-bookworm-slim
RUN apt-get update && apt-get install -y --no-install-recommends openssl ca-certificates && rm -rf /var/lib/apt/lists/*
ENV NODE_ENV=production
WORKDIR /repo
COPY --from=build /repo /repo
WORKDIR /repo/apps/api
EXPOSE 3000
# Apply migrations, seed an empty database when SEED_ONLY_IF_EMPTY=true (hosted test deploys), then start.
CMD ["sh", "-c", "npx prisma migrate deploy && if [ \"$SEED_ONLY_IF_EMPTY\" = \"true\" ]; then npx tsx prisma/seed.ts; fi && node dist/main.js"]
