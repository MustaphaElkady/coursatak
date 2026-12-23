# ADR-005: PostgreSQL & Prisma Schema Conventions, Constraints & Arabic-First Model

- **Status:** Proposed (Awaiting Approval)
- **Date:** 2026-12-19
- **Phase:** Phase 1 — Backend Foundation

## Context

PostgreSQL is the single transactional source of truth for identity, enrollments, device bindings, offline licenses, and security audit history. Poor schema choices (mixed-case identifiers, random UUIDv4 fragmentation, missing FK indexes, missing partial uniqueness constraints, or timezone-naive timestamps) degrade query performance and allow subtle security race conditions.

## Decision

1. **Primary Keys — Time-Ordered UUIDv7 (`@db.Uuid`)**:
   - Every table uses a native PostgreSQL `UUID` primary key generated as **RFC 9562 UUIDv7** (via Prisma `uuid(7)` / application UUIDv7 generator).
   - Preserves external UUID opacity while maintaining sequential B-tree locality, preventing index fragmentation on high-write tables (`audit_logs`, `playback_sessions`, `notifications`, `security_alerts`).
2. **Lowercase `snake_case` SQL Identifiers**:
   - Every Prisma model uses explicit `@@map("plural_snake_case")` and every camelCase field uses `@map("snake_case")`.
   - Zero quoted mixed-case table or column names exist in PostgreSQL.
3. **Strict Column Data Types**:
   - **Timestamps**: Always `TIMESTAMPTZ` (`@db.Timestamptz(6)`) stored in UTC.
   - **Strings**: `TEXT` (no arbitrary `varchar(255)` limits; length bounds enforced in DTO validators and `CHECK` constraints where domain-meaningful).
   - **Money**: `NUMERIC(12, 2)` (`@db.Decimal(12, 2)`) + ISO-4217 3-char `currency` (default `'EGP'`) for `payment_records`.
   - **Structured metadata**: `JSONB` for extensible audit/notification/attestation payloads.
   - **Enumerations**: Explicit PostgreSQL `ENUM` types for bounded state machines.
4. **Mandatory Foreign Key & Composite Indexing**:
   - Every foreign key column has an explicit B-tree index (or leads a composite index) to prevent full table scans on JOINs and referential checks.
   - Composite indexes place equality columns first and range/sort columns last (e.g., `(student_id, status, expires_at)`).
5. **Partial Unique & Filtered Indexes (Custom SQL in Prisma Migrations)**:
   - Enforce critical invariants at the database level using partial indexes added directly to versioned Prisma SQL migrations (idempotently):
     - At most **one `ACTIVE` device binding per student**: `WHERE status = 'ACTIVE'`.
     - Soft-delete-safe unique `phone` and case-insensitive `email` on `users`: `WHERE deleted_at IS NULL`.
     - At most **one `PENDING` or `ACTIVE` enrollment per `(student_id, course_id)`**: `WHERE status IN ('PENDING', 'ACTIVE')`, preserving full historical re-enrollment rows.
     - Small filtered indexes for hot admin queues: pending students (`status = 'PENDING'`), open security alerts (`status = 'OPEN'`), unread notifications (`read_at IS NULL`).
6. **Append-Only Audit & History Tables**:
   - `audit_logs`, `admin_actions`, `enrollment_history`, and `watermark_events` are strictly insert-only at the service/repository layer (no `update`/`delete` methods exposed) and retain evidence even when related records are archived or soft-deleted.
7. **Arabic-First Bilingual Content Fields (Blueprint §5.2)**:
   - Content entities (`subjects`, `courses`, `course_sections`, `lessons`, `course_materials`) store explicit `title_ar` / `name_ar` (required) alongside nullable `title_en` / `name_en` and `description_ar` / `description_en` from Day 1, avoiding breaking migrations when English UI or bilingual courses launch.
8. **Academic Progress Readiness (Blueprint §5.2)**:
   - Include a lightweight `lesson_progress` table (`student_id`, `lesson_id`, `last_position_seconds`, `completion_percentage`, `completed_at`) so Phase 3 mobile lesson progress works cleanly against Phase 1 schema.
9. **Pagination**:
   - Use **cursor-based (keyset) pagination** on `(created_at DESC, id DESC)` for high-volume chronological streams (`audit_logs`, `security_alerts`, `notifications`, `playback_sessions`).
   - Support bounded page/limit (`limit <= 100`) on smaller admin management tables where total counts and page jumping are required by the Arabic RTL data grids in Phase 2.

## Consequences

- **Positive**: Database enforces core security invariants even under concurrent requests; high-write security tables avoid B-tree bloat; fully portable between local Docker PostgreSQL 16 and managed Postgres/Supabase in production.
- **Trade-off**: Prisma migrations will contain small, version-controlled raw SQL additions for partial indexes and `CHECK` constraints (a standard production Prisma practice).
