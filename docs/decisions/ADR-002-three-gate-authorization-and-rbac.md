# ADR-002: Three-Gate Entitlement Model, RBAC & Resource Ownership

- **Status:** Proposed (Awaiting Approval)
- **Date:** 2026-12-19
- **Phase:** Phase 1 — Backend Foundation

## Context

A student must only be able to access course content or obtain a video playback/offline DRM license when their account, course enrollment, and physical device installation are all independently valid. Furthermore, this is a multi-instructor platform where Instructor A must never view or modify Instructor B's courses, materials, or enrolled students.

## Decision

### 1. Three Independent Security Gates
Every protected student content/media request (`lessons`, `documents`, `video/online-authorization`, `offline-licenses/request`) must pass **three decoupled server-side verification gates** orchestrated by a dedicated `EntitlementGuard` / `EntitlementVerificationService`:

| Gate | Source of Truth | Failure Mode |
|---|---|---|
| **Gate 1 — Identity & Account Status** | Valid JWT access token (not revoked / session active) + `users.status === 'ACTIVE'` and `deleted_at IS NULL` | `401 AUTH_TOKEN_INVALID` or `403 AUTH_ACCOUNT_PENDING` / `AUTH_ACCOUNT_SUSPENDED` / `AUTH_ACCOUNT_BANNED` / `AUTH_ACCOUNT_REJECTED` |
| **Gate 2 — Course Enrollment Validity** | `enrollments` row for `(student_id, course_id)` with `status === 'ACTIVE'` and `(expires_at IS NULL OR expires_at > NOW())` | `403 ENROLLMENT_REQUIRED` / `ENROLLMENT_PENDING` / `ENROLLMENT_EXPIRED` / `ENROLLMENT_REVOKED` |
| **Gate 3 — Device Binding & Security Clearance** | Active `device_bindings` row matching authenticated `app_instance_id` + valid request proof/device header + no active device block (`status === 'ACTIVE'`) | `403 DEVICE_NOT_BOUND` / `DEVICE_UNRECOGNIZED_HOLD` / `DEVICE_REVOKED` / `DEVICE_BLOCKED` |

Revoking an enrollment, banning an account, or revoking/resetting a device flips a single authoritative state without mutating the other two layers or requiring account deletion.

### 2. Authentication & Session Architecture
- **Password hashing**: `Argon2id` (`memoryCost: 65536`, `timeCost: 3`, `parallelism: 1`).
- **Identifiers**: Students register with normalized E.164 `phone` (required, unique among non-deleted users) and optional `email` (unique case-insensitively when provided). Admins/Instructors authenticate via `email` or `phone`.
- **Tokens**:
  - Short-lived signed JWT **Access Token** (`15m` TTL) carrying `sub` (user UUID), `roles`, `jti`, `sid` (session/token family ID), and `did` (bound device ID for students, nullable for web staff).
  - Opaque cryptographically random **Refresh Token** (`30d` TTL), stored in `refresh_tokens` as a **SHA-256 hash** with `family_id`, `replaced_by_id`, `device_binding_id`, `expires_at`, and `revoked_at`.
  - **Refresh Token Rotation & Reuse Detection**: Every refresh rotates the token inside a DB transaction. Presenting an already-rotated/revoked refresh token immediately revokes the entire `family_id` and records a security audit event.
  - **Immediate Revocation Cache**: Revoked `user_id` status changes (ban/suspend) and revoked `device_binding_id`s are written to Redis (short TTL >= access token lifetime) so active JWTs are rejected immediately without waiting 15 minutes for expiry.
- **Rate limiting**: Redis-backed NestJS Throttler with progressive login lockout per `(identifier, ip)` and strict limits on registration, login, refresh, and password reset endpoints.
- **Password reset**: Tokenized, single-use, time-limited (`30m`) reset tokens stored hashed in `password_reset_tokens`; completing a reset revokes all active refresh tokens for the user.

### 3. Five-Role RBAC + Explicit Resource Ownership
Supported roles in `roles`:
- `SUPER_ADMIN` — Unrestricted platform control, system settings, security policies, instructor provisioning, admin management.
- `ADMIN` — Student approvals, manual payment verification, course-specific enrollment grants/revocations, device resets, security alerts, operational oversight.
- `INSTRUCTOR` — Full CRUD strictly scoped to courses where `course.instructor_id === actor.instructor.id` (and their sections, lessons, materials, thumbnails, video assets, and read-only view of enrollments in their own courses).
- `ASSISTANT` — Explicitly delegated permissions to a **specific instructor** (and optionally specific courses) stored in `instructor_assistants` (JSONB/bitmask permission grants such as `MANAGE_LESSONS`, `MANAGE_MATERIALS`, `VIEW_ENROLLMENTS`). Cannot act outside granted scopes or perform admin/security actions.
- `STUDENT` — Read-only access to public catalog metadata + protected access strictly to `ACTIVE` enrolled courses on their bound device.

### 4. Separation of Account Approval & Course Enrollment
- Student registration creates `users.status = 'PENDING'` plus a `student_profiles` row.
- Admin approving a student's account (`PENDING -> ACTIVE`) does **not** unlock any courses automatically.
- Each course requires an explicit `enrollments` record (`PENDING -> ACTIVE`) backed by an audited `enrollment_approvals` decision and optional `payment_records` verification.

## Consequences

- **Positive**: Zero cross-instructor data leakage; instant enforcement of bans, suspensions, enrollment revocations, and device resets; clean auditability of every authorization decision.
- **Trade-off**: Every protected student request performs lightweight indexed lookups (cached in Redis where safe, invalidated synchronously on status changes).
