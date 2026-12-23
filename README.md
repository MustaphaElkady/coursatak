# Coursatak — Multi-Instructor Arabic EdTech Platform (Chemistry First, Multi-Subject Ready)

Production-oriented, modular API-first Arabic EdTech monorepo with centralized identity, course-specific manual payment/enrollment approval, strict single-device cryptographic binding, real-time Security Center alerts, and VdoCipher-backed online/offline DRM playback protection.

---

## Visual Showcase

![Coursatak Overview — Admin Dashboard & Flutter Student App](docs/screenshots/01-overview-web-and-mobile.png)

| Real-Time Security Center | Flutter Student App (Android & iOS) |
| :---: | :---: |
| ![Real-Time Security Center](docs/screenshots/02-security-center.png) | ![Flutter Student App](docs/screenshots/03-flutter-student-app.png) |

![Courses Studio & Manual Payment Approvals](docs/screenshots/04-courses-and-approvals.png)

---

## Implementation Status

| Phase | Scope | Status |
| :--- | :--- | :--- |
| **Pre-Coding** | Architecture Blueprint, ADRs (`ADR-001`–`ADR-007`), ERD, OpenAPI v1 & Security Threat Model | Complete |
| **Phase 1** | Backend API (`apps/api`, `packages/*`) — NestJS, Prisma, PostgreSQL (31 tables), Redis + BullMQ | Complete & Verified |
| **Phase 2** | Admin & Instructor Web Dashboard (`apps/web`) — Next.js 15 Arabic RTL, HttpOnly BFF, Live Security WS | Complete & Verified |
| **Phase 3** | Flutter Student Mobile App (`apps/mobile`) — Arabic RTL, Material 3, Ed25519 Device Binding, 17 Screens | Complete & Verified |
| **Phase 4** | Protected Video Player, VdoCipher DRM Adapter, Encrypted Offline Downloads, Moving Watermark & Native Anti-Capture | Complete & Verified |
| **Phase 5** | Instructor Tablet Screen-Recording, Hardware Auto-Compression & Resumable Auto-Upload Studio (`ADR-007`) | Planned |

---

## Repository Structure

```text
coursatak/
├── apps/
│   ├── api/                 # NestJS + Prisma + PostgreSQL + Redis + BullMQ Backend (20 modules)
│   ├── web/                 # Next.js 15 Arabic RTL Admin & Instructor Dashboard (25 routes)
│   └── mobile/              # Flutter Student Mobile App (Android & iOS, Arabic RTL, VdoCipher DRM)
├── packages/
│   ├── shared-types/        # Shared enums, roles, watermark & pagination types
│   ├── api-contracts/       # Standardized API envelopes, headers, and error codes
│   ├── validation/          # Shared phone normalization, masking, regex & bounds
│   └── localization/        # Bilingual Arabic/English error message catalog
├── infrastructure/
│   └── docker/              # Multi-stage Node 22 Dockerfiles
├── scripts/
│   └── launch-android-dev.ps1 # Windows local Android emulator + Flutter debug helper
├── docs/
│   ├── decisions/           # Architecture Decision Records (ADR-001 through ADR-007)
│   ├── database/            # PostgreSQL ERD, 31-table schema spec & partial indexes
│   ├── api/                 # Versioned /api/v1 REST & WebSocket API contract
│   ├── architecture/        # System topology, Web Dashboard & Flutter Mobile architecture
│   └── security/            # 3-gate entitlement engine, device binding & Phase 4 DRM test matrix
├── docker-compose.yml
├── .env.example
├── package.json
└── pnpm-workspace.yaml
```

---

## Architecture Highlights

- **Three Independent Security Gates** (`EntitlementVerificationService`):
  1. **Identity & Status Gate**: Short-lived JWT (`15m`), Argon2id password hashing, rotating refresh tokens with family reuse detection, and immediate Redis-backed ban/suspension invalidation.
  2. **Course Enrollment Gate**: Approving a student account (`PENDING -> ACTIVE`) never auto-unlocks courses; every course requires an explicit, audited, course-specific `ACTIVE` enrollment.
  3. **Single-Device Binding Gate**: Cryptographic installation identity (Ed25519 / ECDSA P-256 challenge-response proof) + Play Integrity / Apple App Attest verification port + server-side reinstall vs. second-device risk classifier + PostgreSQL partial unique index enforcing at most **one `ACTIVE` device per student**.
- **20 Independent NestJS Modules**: `Auth`, `Users`, `Roles`, `Students`, `Instructors` (with `OwnershipService` & delegated `ASSISTANT` scopes), `Subjects`, `Courses`, `Sections`, `Lessons`, `Documents`, `Payments`, `Approvals`, `Enrollments`, `Devices`, `SecurityAlerts`, `Video`, `OfflineLicenses`, `Notifications` (persist-before-dispatch BullMQ + Socket.IO `/ws/security` & `/ws/notifications`), `AuditLogs` (append-only), `Settings`.
- **31 Normalized PostgreSQL Tables**: Time-ordered `UUIDv7` primary keys, lowercase `snake_case` SQL identifiers, `TIMESTAMPTZ`, `NUMERIC(12,2)`, mandatory foreign-key indexes, partial unique indexes, and idempotent `CHECK` constraints.
- **Production DRM & Native Anti-Capture (Phase 4)**:
  - `DrmProviderPort` supporting `VdoCipherDrmAdapter` (VdoCipher REST API v3 OTP + `licenseRules` + server-side moving `rtext` watermark) and `PlaceholderDrmAdapter` for local dev without paid credentials.
  - Native Android `FLAG_SECURE` + API 34 `ScreenCaptureCallback` + Play Integrity channel, and iOS `UIScreen.capturedDidChangeNotification` native privacy curtain + App Switcher shield + App Attest channel.
  - Encrypted offline downloads via `vdocipher_flutter` paired with backend `OfflineLicenses` expiry & revocation verification.

---

## Reviewer Quick Start (Docker — No Local Node.js Required)

1. **Copy environment template** (customize secrets before any non-local deployment; never commit `.env`):
   ```bash
   cp .env.example .env
   ```
2. **Start PostgreSQL 16 & Redis 7**:
   ```bash
   docker compose up -d postgres redis
   ```
3. **Install dependencies, build shared packages, run migrations & seed**:
   ```bash
   docker compose run --rm api sh -c "pnpm install && pnpm --filter './packages/*' build && pnpm --filter @coursatak/api prisma:migrate:deploy && pnpm --filter @coursatak/api prisma:generate && pnpm --filter @coursatak/api prisma:seed"
   ```
4. **Start the API server & Arabic RTL Web Dashboard**:
   ```bash
   docker compose up -d api web
   ```
   - **Admin & Instructor Dashboard (Arabic RTL)**: `http://localhost:3001`
   - **REST API Base URL**: `http://localhost:3000/api/v1`
   - **OpenAPI / Swagger UI**: `http://localhost:3000/api/docs`
   - **Health Checks**: `GET /api/v1/health/live`, `GET /api/v1/health/ready`
   - **WebSockets**: `ws://localhost:3000/ws/security` (Admin/Super Admin) & `ws://localhost:3000/ws/notifications`
   - **Local Seeded Super Admin** (from `.env.example`): phone `+201000000001` / password `ChangeMe!SuperAdmin2026`

*(Optional local S3-compatible storage: `docker compose --profile storage up -d s3`)*

---

## Running Automated Tests

```bash
# Backend unit tests (VdoCipher adapter, device risk classifier, watermark signing, crypto/UUIDv7)
docker compose run --rm api pnpm --filter @coursatak/api test

# Backend end-to-end integration tests against live PostgreSQL + Redis
docker compose run --rm api pnpm --filter @coursatak/api test:e2e

# Frontend Arabic RTL & Security Center automated tests (Vitest + React Testing Library)
docker compose run --rm web pnpm --filter @coursatak/web test

# Full TypeScript monorepo typecheck and production build (packages + NestJS API + Next.js Web)
docker compose run --rm web sh -c "pnpm typecheck && pnpm build"

# Flutter mobile app static analysis and widget/DRM tests (requires Flutter SDK)
cd apps/mobile && flutter pub get && flutter analyze && flutter test
```

---

## Documentation Index

- [Architecture Decision Records (ADRs)](docs/decisions/README.md)
  - [ADR-007: Instructor Tablet Screen-Recording & Auto-Upload Studio (Phase 5)](docs/decisions/ADR-007-instructor-tablet-recording-and-auto-upload.md)
- [Database ERD & PostgreSQL Schema Spec](docs/database/erd-and-schema-design.md)
- [REST API v1 & WebSocket Contract](docs/api/api-contract-v1.md)
- [System Architecture & Module Layering](docs/architecture/system-architecture.md)
- [Phase 2 Web Dashboard Architecture](docs/architecture/phase2-web-dashboard.md)
- [Phase 3 Flutter Mobile App Architecture](docs/architecture/phase3-mobile-app.md)
- [Device Security & Three-Gate Entitlement Flows](docs/security/device-and-entitlement-security.md)
- [Phase 4 DRM & Anti-Capture Security Test Matrix](docs/security/phase4-drm-security-test-matrix.md)
