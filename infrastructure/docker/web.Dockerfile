FROM node:22-bookworm-slim AS base

RUN corepack enable && corepack prepare pnpm@9.15.4 --activate
WORKDIR /workspace

FROM base AS dev
EXPOSE 3001
CMD ["pnpm", "--filter", "@coursatak/web", "dev"]
