# ADR-001: Monorepo Structure, Stack & Local Runtime Strategy

- **Status:** Proposed (Awaiting Approval)
- **Date:** 2026-12-19
- **Phase:** Phase 1 — Backend Foundation

## Context

The platform consists of three client/server surfaces sharing one authoritative security and entitlement model:
1. **Backend API (`apps/api`)** — NestJS + TypeScript + Prisma + PostgreSQL + Redis + BullMQ (Phase 1).
2. **Admin & Instructor Web Dashboard (`apps/web`)** — Next.js App Router + React + TypeScript + Arabic RTL (Phase 2).
3. **Student Mobile App (`apps/mobile`)** — Flutter + Dart + native Kotlin/Swift security & DRM modules (Phases 3–4).

Workspace inspection of `d:\projects\coursatak` confirmed:
- The workspace directory is currently empty (no Git history or existing files).
- `git` (2.55.0) and `docker` (28.5.2) are installed and available on `PATH`.
- `node`, `npm`, `pnpm`, and `flutter` are **not** currently present on `PATH`.

## Decision

1. **Repository root**: Initialize the monorepo directly in `d:\projects\coursatak` (rather than nesting another `arabic-edtech-platform/` subfolder), keeping the exact directory layout from Blueprint §2.2:
   ```text
   coursatak/
   ├── apps/
   │   ├── api/                 # Phase 1: NestJS backend
   │   ├── web/                 # Phase 2: Next.js Arabic RTL dashboard
   │   └── mobile/              # Phases 3-4: Flutter student app
   ├── packages/
   │   ├── api-contracts/       # Shared OpenAPI types / error codes / envelopes
   │   ├── shared-types/        # Shared enums & domain value types
   │   ├── validation/          # Shared Zod / validation constants
   │   └── localization/        # Shared Arabic/English error & domain strings
   ├── infrastructure/
   │   ├── docker/              # Dockerfiles (dev & prod)
   │   ├── deployment/
   │   ├── monitoring/
   │   └── backups/
   ├── docs/
   │   ├── architecture/
   │   ├── api/
   │   ├── database/
   │   ├── security/
   │   └── decisions/
   ├── .github/workflows/
   ├── docker-compose.yml
   ├── .env.example
   ├── package.json
   └── pnpm-workspace.yaml
   ```
2. **Package manager**: Use **`pnpm` workspaces** (Node.js 22 LTS) for strict dependency isolation, fast installs, and clean cross-package TypeScript contracts between `apps/api`, `apps/web`, and `packages/*`.
3. **Local runtime & Docker parity**:
   - Provide `docker-compose.yml` running **PostgreSQL 16**, **Redis 7**, **MinIO (S3-compatible object storage for local dev)**, and an optional **`api` dev container** (`node:22-alpine` + `pnpm`) so all Prisma migrations, NestJS builds, and Jest unit/integration tests can run either natively (once Node 22 + pnpm are installed) OR seamlessly inside Docker with zero host Node dependency.
4. **Configuration & secrets**:
   - All runtime settings validated at boot with strict schema validation (fail fast on missing secrets or invalid URLs).
   - No real credentials committed to Git; `.env.example` documents every variable; Super Admin bootstrap reads credentials strictly from environment variables and runs idempotently.

## Consequences

- **Positive**: Phase 2 (`apps/web`) immediately consumes generated OpenAPI/shared TypeScript contracts without model drift; Docker-first API container eliminates "works on my machine" issues and unblocks Phase 1 execution even before local Node.js is installed.
- **Trade-off**: Slightly more initial workspace scaffolding than a standalone NestJS folder, justified by strict multi-phase continuity.
