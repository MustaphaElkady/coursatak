# System Architecture — Backend Foundation (Phase 1)

This document defines the modular NestJS architecture, module dependency boundaries, request pipeline, integration ports, and staged Phase 1 build plan for the **Coursatak Multi-Instructor Arabic EdTech Platform**.

---

## 1. High-Level System Topology

```mermaid
flowchart TB
    subgraph Clients["Client Applications"]
        MOBILE["Flutter Student App (Android / iOS)"]
        WEB["Next.js Arabic RTL Dashboard (Admin / Instructor)"]
    end

    subgraph API["NestJS Backend API (apps/api)"]
        GW["HTTP REST /api/v1 + WebSocket Gateways"]
        SEC["Auth, RBAC, Ownership & 3-Gate Entitlement Pipeline"]
        MODS["20 Domain Modules (Controllers -> Services -> Prisma)"]
        PORTS["Hexagonal Integration Ports"]
        WORKERS["BullMQ Background Workers"]
    end

    subgraph Data["Core Infrastructure"]
        PG["PostgreSQL 16 (Authoritative Relational Store)"]
        REDIS["Redis 7 (Revocation Cache, Challenges, Rate Limits, BullMQ, WS Pub/Sub)"]
        S3["S3-Compatible Object Storage (PDFs, Thumbnails, Receipts)"]
    end

    subgraph External["External Providers (Server-Only Secrets)"]
        DRM["Managed DRM Provider (Placeholder -> VdoCipher)"]
        ATTEST["Play Integrity / Apple App Attest"]
        MSG["Push / Email Providers"]
    end

    MOBILE -->|HTTPS + Device Proof| GW
    WEB -->|HTTPS + WebSocket| GW
    GW --> SEC --> MODS
    MODS --> PG
    MODS --> REDIS
    MODS --> PORTS
    MODS -->|Persist First, Enqueue Job| WORKERS
    WORKERS --> REDIS
    WORKERS --> PG
    WORKERS --> MSG
    WORKERS -->|Emit Live Alerts| GW
    PORTS --> S3
    PORTS --> DRM
    PORTS --> ATTEST
```

---

## 2. NestJS Modular Architecture (20 Domain Modules)

Every module has a single domain responsibility and strictly prohibits business logic inside controllers:
- **Controller:** HTTP routing, Swagger decorators, DTO validation, Guard metadata, delegating to Service.
- **Service:** Domain rules, transaction boundaries (`prisma.$transaction`), audit logging, and event dispatch.
- **Guards & Decorators:** `JwtAuthGuard`, `AccountStatusGuard`, `RolesGuard`, `ResourceOwnershipGuard`, `DeviceBindingGuard`, `EnrollmentEntitlementGuard`, `ThrottlerGuard`.

### Acyclic Module Dependency Layers

| Layer | Modules | Responsibilities |
|---|---|---|
| **0. Core / Infra** | `ConfigModule`, `PrismaModule`, `RedisModule`, `AuditLogsModule`, `SettingsModule` | Env schema validation, DB pooling, Redis cache/locks, append-only auditing, platform settings & security policies |
| **1. Identity** | `RolesModule`, `UsersModule`, `StudentsModule`, `InstructorsModule` | User lifecycle, 5-role RBAC, student profiles, instructor provisioning, delegated `ASSISTANT` scopes |
| **2. Device & Alerts** | `DevicesModule`, `SecurityAlertsModule`, `NotificationsModule` | Cryptographic device binding, attestation verification, risk scoring, persist-before-dispatch alerts, WebSocket & BullMQ delivery |
| **3. Authentication** | `AuthModule` | Registration (`PENDING`), login + device binding trigger, Argon2id hashing, rotating refresh tokens + reuse detection, password reset |
| **4. Curriculum** | `SubjectsModule`, `CoursesModule`, `SectionsModule`, `LessonsModule`, `DocumentsModule` | Multi-subject catalog, ownership-enforced course authoring, lesson ordering, progress tracking, pre-signed S3 PDF/thumbnail management |
| **5. Access & Billing** | `PaymentsModule`, `EnrollmentsModule`, `ApprovalsModule` | Manual payment verification, course-specific enrollment approval/expiry/revocation, immutable `enrollment_history` |
| **6. Protected Media** | `VideoModule`, `OfflineLicensesModule` | Provider-agnostic `DrmProviderPort`, 3-gate online playback auth, heartbeat/session tracking, persistent offline DRM license lifecycle, watermark signing |

---

## 3. Hexagonal Integration Ports (`src/integrations/`)

All third-party dependencies sit behind injectable TypeScript interfaces so vendors can be swapped without touching domain modules:

| Port Directory | Interface | Phase 1 Implementation | Production Target |
|---|---|---|---|
| `drm-provider/` | `DrmProviderPort` | `PlaceholderDrmAdapter` (blocked in prod unless explicitly allowed) | `VdoCipherDrmAdapter` (Phase 4) |
| `storage-provider/` | `StorageProviderPort` | `S3StorageAdapter` (MinIO in Docker dev / AWS S3 or R2 in prod) | S3-compatible private bucket with signed URLs |
| `push-provider/` | `PushProviderPort` + `EmailProviderPort` | `LoggingNotificationAdapter` + SMTP/FCM-ready interface | Firebase Cloud Messaging + Transactional Email |
| `payment-verification/` | `PaymentVerificationPort` | `ManualAdminVerificationAdapter` | Optional gateway webhook extension later |
| `devices/attestation/` | `AttestationVerifierPort` | Strict production verifier interface + `NODE_ENV=test/dev` mock verifier | Google Play Integrity + Apple App Attest / DeviceCheck |

---

## 4. Environment Variable Contract (`.env.example`)

Never commit real secrets. Every variable is validated via Zod/Joi at API startup:

| Category | Variables |
|---|---|
| **Runtime** | `NODE_ENV`, `PORT`, `API_PREFIX=api/v1`, `CORS_ORIGINS`, `SWAGGER_ENABLED` |
| **Database** | `DATABASE_URL` (PostgreSQL 16 connection string) |
| **Redis** | `REDIS_URL` (or `REDIS_HOST`, `REDIS_PORT`, `REDIS_PASSWORD`) |
| **Auth & Crypto** | `JWT_ACCESS_SECRET`, `JWT_ACCESS_TTL=15m`, `JWT_REFRESH_TTL_DAYS=30`, `DEVICE_SIGNAL_PEPPER`, `WATERMARK_SIGNING_SECRET` |
| **Bootstrap Admin** | `BOOTSTRAP_SUPER_ADMIN_EMAIL`, `BOOTSTRAP_SUPER_ADMIN_PHONE`, `BOOTSTRAP_SUPER_ADMIN_NAME`, `BOOTSTRAP_SUPER_ADMIN_PASSWORD` |
| **Object Storage** | `S3_ENDPOINT`, `S3_REGION`, `S3_BUCKET`, `S3_ACCESS_KEY_ID`, `S3_SECRET_ACCESS_KEY`, `S3_FORCE_PATH_STYLE` |
| **DRM Provider** | `DRM_PROVIDER=PLACEHOLDER`, `ALLOW_PLACEHOLDER_DRM=true` (dev/test only), `VDOCIPHER_API_SECRET` (Phase 4) |
| **Attestation** | `ATTESTATION_MODE=STRICT|DEV_MOCK`, `GOOGLE_PLAY_INTEGRITY_PACKAGE_NAME`, `APPLE_APP_ATTEST_TEAM_ID`, `APPLE_APP_ATTEST_BUNDLE_ID` |
| **Rate Limiting** | `THROTTLE_DEFAULT_TTL_MS=60000`, `THROTTLE_DEFAULT_LIMIT=120`, `AUTH_LOGIN_MAX_ATTEMPTS=5` |

---

## 5. Local Development & Workspace Audit Findings

Repository inspection of `d:\projects\coursatak` established:
- Workspace directory is empty (clean slate for monorepo initialization).
- `git` (2.55.0) and `docker` (28.5.2) are installed and available.
- `node`, `npm`, `pnpm`, and `flutter` are not currently on `PATH`.

**Phase 1 Execution Strategy:**
`docker-compose.yml` will define `postgres:16-alpine`, `redis:7-alpine`, `minio/minio`, and a `node:22-alpine` (`pnpm`) `api-dev` container mounting `d:\projects\coursatak`, enabling full Prisma migration, typechecking, build, and automated Jest unit + integration test execution via Docker immediately (and identically on host once Node.js 22 LTS + `pnpm` are installed).

---

## 6. Staged Phase 1 Implementation Sequence (Post-Approval)

Upon approval of this architecture package, Phase 1 will be built incrementally in 6 verifiable stages:

1. **Stage 1 — Monorepo & Infrastructure Bootstrap:** Root `pnpm` workspace, `packages/shared-types` & `packages/api-contracts`, `docker-compose.yml`, NestJS skeleton, config validation, global filters/interceptors/Swagger, health probes.
2. **Stage 2 — Database Schema, Migrations & Seed:** Complete 31-table `prisma/schema.prisma`, initial migration with custom partial unique indexes & `CHECK` constraints, idempotent `prisma/seed.ts`.
3. **Stage 3 — Auth, RBAC, Ownership & Audit Core:** `AuditLogsModule`, `SettingsModule`, `RolesModule`, `UsersModule`, `AuthModule` (Argon2id, JWT, rotating refresh tokens + reuse detection, rate limiting, password reset), `StudentsModule`, `InstructorsModule` + assistant delegations.
4. **Stage 4 — Device Binding Engine, Security Alerts & Realtime Notifications:** `DevicesModule` (cryptographic proof + attestation port + risk classifier), `SecurityAlertsModule` (all 3 admin actions + `HOLD_FOR_ADMIN_APPROVAL` / `STRICT_AUTO_BAN`), `NotificationsModule` (persist-before-dispatch, BullMQ workers, Socket.IO `/ws/security` & `/ws/notifications`).
5. **Stage 5 — Curriculum, Payments, Enrollments & Approvals:** `SubjectsModule`, `CoursesModule`, `SectionsModule`, `LessonsModule`, `DocumentsModule` (S3 pre-signed URLs), `PaymentsModule`, `ApprovalsModule`, `EnrollmentsModule` (course-specific approval, expiry, revocation, history).
6. **Stage 6 — Video Authorization Foundation, Offline Licenses & Full Test Suite:** `VideoModule`, `OfflineLicensesModule`, `PlaceholderDrmAdapter`, signed watermark builder, 3-gate `EntitlementVerificationService`, and comprehensive automated unit + integration tests covering all 14 Prompt 1 §12 security scenarios.
