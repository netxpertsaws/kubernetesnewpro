FROM node:20-alpine

RUN corepack enable
WORKDIR /app

# Copy workspace
COPY pnpm-workspace.yaml package.json ./
COPY apps/api/package.json apps/api/package.json
COPY packages/shared/package.json packages/shared/package.json
COPY packages/prompts/package.json packages/prompts/package.json
COPY packages/model-adapter/package.json packages/model-adapter/package.json
COPY packages/triage-engines/package.json packages/triage-engines/package.json

RUN pnpm install --frozen-lockfile=false

# Copy source
COPY packages/shared packages/shared
COPY packages/prompts packages/prompts
COPY packages/model-adapter packages/model-adapter
COPY packages/triage-engines packages/triage-engines
COPY apps/api apps/api

# Build workspace dependencies used by api
RUN pnpm --filter @ktt/shared build \
  && pnpm --filter @ktt/prompts build \
  && pnpm --filter @ktt/model-adapter build \
  && pnpm --filter @ktt/triage-engines build \
  && pnpm --filter @ktt/api build

EXPOSE 8080
CMD ["pnpm", "--filter", "@ktt/api", "start"]
