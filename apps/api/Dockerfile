# Build context: repository root  (docker compose --profile full up --build)
# Base image ships Chromium + fonts deps for Playwright PDF rendering.
FROM mcr.microsoft.com/playwright:v1.48.2-jammy AS build
WORKDIR /repo
COPY package.json package-lock.json* turbo.json tsconfig.base.json ./
COPY packages ./packages
COPY apps/api ./apps/api
RUN npm ci || npm install
RUN npx turbo run build --filter=@campus/api...

FROM mcr.microsoft.com/playwright:v1.48.2-jammy
ENV NODE_ENV=production
WORKDIR /repo
COPY --from=build /repo /repo
WORKDIR /repo/apps/api
EXPOSE 3000
# Apply migrations (or push the schema on a fresh checkout without migrations), then start.
# SEED_ONLY_IF_EMPTY=true (hosted test deploys) loads the demo accounts into an empty database.
CMD ["sh", "-c", "if [ -d prisma/migrations ]; then npx prisma migrate deploy; else npx prisma db push --skip-generate; fi && if [ \"$SEED_ONLY_IF_EMPTY\" = \"true\" ]; then npx tsx prisma/seed.ts; fi && node dist/main.js"]
