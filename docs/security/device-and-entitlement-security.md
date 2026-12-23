# Device Security, Three-Gate Entitlement & Offline DRM Architecture

This document details the security flows, threat boundaries, RBAC/ownership rules, and automated security verification matrix for Phase 1.

---

## 1. Three-Gate Entitlement Verification Flow

Every protected student request (lesson playback authorization, offline license issuance/renewal, or protected PDF access) executes three independent server-side checks in strict order:

```mermaid
flowchart TD
    REQ["Protected Student Request (Lesson / PDF / Video / Offline License)"] --> G1{"Gate 1: JWT Valid + User ACTIVE + Not Revoked in Redis?"}
    G1 -->|No| D1["401 / 403 AUTH_ACCOUNT_* (Deny Immediately)"]
    G1 -->|Yes| G2{"Gate 2: Enrollment ACTIVE for Course + Not Expired?"}
    G2 -->|No| D2["403 ENROLLMENT_* (Deny Immediately)"]
    G2 -->|Yes| G3{"Gate 3: Bound Device ACTIVE + Instance/Signature Valid + No Blocking Open Alert?"}
    G3 -->|No| D3["403 DEVICE_* / VIDEO_PLAYBACK_BLOCKED (Deny + Audit)"]
    G3 -->|Yes| ALLOW["Authorize Request (Issue Short-Lived Token / Signed URL / DRM Auth + Watermark)"]
```

---

## 2. Single-Device Binding & Second-Device Detection Sequence

```mermaid
sequenceDiagram
    actor Student
    participant App as Flutter Mobile App
    participant API as NestJS Auth + Devices Engine
    participant DB as PostgreSQL
    participant Queue as BullMQ + Redis
    participant Admin as Admin Security Center (WS)

    Student->>App: Enter phone + password
    App->>API: POST /api/v1/auth/challenge
    API-->>App: challengeId + nonce (120s TTL)
    App->>App: Sign canonical payload with Keystore/Enclave private key
    App->>API: POST /api/v1/auth/login (credentials + deviceContext + signature + attestation)
    API->>DB: Verify Argon2id password & user.status == ACTIVE
    API->>API: Verify challenge nonce, signature, and Play Integrity / App Attest
    API->>DB: Query active device_bindings for student_id

    alt No ACTIVE binding exists (First approved login)
        API->>DB: INSERT device_bindings (status = ACTIVE) + audit_logs
        API-->>App: 200 OK (accessToken, refreshToken, deviceBinding)
    else Matches bound app_instance_id AND stored public_key
        API->>DB: UPDATE device_bindings.last_seen_at + issue tokens
        API-->>App: 200 OK (accessToken, refreshToken)
    else Unrecognized installation (app_instance_id or public_key mismatch)
        API->>API: Run server-side Risk Classifier (REINSTALL vs SECOND_DEVICE vs INTEGRITY_FAILURE)
        API->>DB: Read active security_policies.device_security_mode
        alt Mode == HOLD_FOR_ADMIN_APPROVAL (Default)
            API->>DB: TX: Keep existing binding intact + INSERT security_alerts (OPEN) + audit_logs
            API->>Queue: Enqueue security-alerts-dispatch job
            Queue->>Admin: WS event security.alert.created + live openAlertCount
            API-->>App: 403 DEVICE_UNRECOGNIZED_HOLD
        else Mode == STRICT_AUTO_BAN
            API->>DB: TX: SET user.status=BANNED + revoke tokens/licenses + INSERT security_alerts (BANNED) + audit_logs
            API->>Queue: Invalidate Redis auth cache + notify admins
            Queue->>Admin: WS event security.alert.created (status=BANNED)
            API-->>App: 403 DEVICE_AUTO_BANNED
        end
    end
```

---

## 3. Server-Side Risk Classification Heuristic

Because device fingerprints are **not** guaranteed permanent hardware identifiers, the risk engine evaluates multiple signals and persists the full structured breakdown in `security_alerts.risk_signals`:

| Signal / Condition | Classification | Score Range | Notes |
|---|---|---|---|
| Attestation failed (`FAILED`) OR invalid cryptographic signature on known `app_instance_id` | `INTEGRITY_FAILURE` | `85–100` | Possible tampering, rooted/jailbroken device, or key extraction attempt |
| Different `platform` (Android vs iOS) OR different `device_model` OR active playback session on original device within last 10 minutes | `SECOND_DEVICE` | `75–95` | High-confidence account sharing attempt |
| Same `platform` AND same `device_model` AND matching server-peppered vendor/device signal AND passing attestation AND no concurrent active session | `REINSTALL` | `35–55` | Classified explicitly as *possible reinstall* for human admin review, never auto-labeled as proven fraud |
| Same `platform` AND same `device_model` BUT divergent signals or unfamiliar country/IP jump | `SECOND_DEVICE` | `60–75` | Moderate-high risk; flagged for admin comparison |

### Admin Resolution Actions (Transactional & Audited)
All three actions require `SUPER_ADMIN` or `ADMIN` role, an `OPEN` alert (optimistic concurrency check -> `409 CONFLICT_ALERT_ALREADY_RESOLVED` if already handled), and a mandatory `reason`:

1. **`APPROVE_AND_RESET_DEVICE`**:
   - Existing `ACTIVE` `device_bindings` -> `REVOKED` (`revoked_at`, `revoked_by_id`, `revoke_reason`).
   - All active `refresh_tokens` for that binding -> revoked; Redis revocation marker set immediately.
   - All active `playback_sessions` -> ended (`termination_reason = 'DEVICE_RESET'`).
   - All `ISSUED`/`DOWNLOADED`/`ACTIVE` `offline_licenses` for the old binding -> `REVOCATION_PENDING` + provider revocation hook invoked.
   - `security_alerts.status` -> `APPROVED`; immutable rows appended to `admin_actions` (with `before_state` & `after_state`) and `audit_logs`.
   - Student notified (`DEVICE_RESET`) so they can log in cleanly and bind the new installation.
2. **`KEEP_BLOCKED`**:
   - Existing `ACTIVE` binding remains untouched.
   - `security_alerts.status` -> `BLOCKED`; immutable rows appended to `admin_actions` & `audit_logs`.
3. **`PERMANENTLY_BAN`**:
   - `users.status` -> `BANNED`; Redis immediate ban marker written.
   - All `refresh_tokens` revoked; active `device_bindings` -> `BLOCKED`; active `playback_sessions` ended (`ACCOUNT_BANNED`); active `offline_licenses` -> `REVOCATION_PENDING`.
   - `security_alerts.status` -> `BANNED`; immutable rows appended to `admin_actions` & `audit_logs`.

---

## 4. Offline DRM License Lifecycle & Honest Security Boundaries

```mermaid
stateDiagram-v2
    [*] --> REQUESTED
    REQUESTED --> VALIDATING
    VALIDATING --> DENIED : Any of 3 Gates failed
    VALIDATING --> ISSUED : Gates 1-3 passed & Provider issued license
    ISSUED --> DOWNLOADED : Encrypted media stored privately
    DOWNLOADED --> ACTIVE : Playback ready on bound device
    ACTIVE --> EXPIRED : Rental window (default 7d) elapsed
    ISSUED --> REVOCATION_PENDING : Account/Enrollment/Device revoked
    DOWNLOADED --> REVOCATION_PENDING : Account/Enrollment/Device revoked
    ACTIVE --> REVOCATION_PENDING : Account/Enrollment/Device revoked
    REVOCATION_PENDING --> REVOKED : Device reconnects (/offline-licenses/sync) or provider confirms online revocation
    EXPIRED --> [*]
    DENIED --> [*]
    REVOKED --> [*]
```

### Explicit Security Limitations (No False Guarantees)
- **Offline Revocation Window:** Server-side revocation is **instant** for online playback, renewals, and new downloads. However, a completely offline phone with an already-issued persistent DRM license cannot receive a remote kill signal until either (a) the DRM rental window (`expires_at`, default 7 days, configurable down to 1–3 days for high-sensitivity courses) expires locally, or (b) the app reconnects and calls `POST /api/v1/offline-licenses/sync`, which returns revoked license IDs for mandatory local deletion.
- **Screen Capture Defense-in-Depth:** Android `FLAG_SECURE`, iOS capture-state blackout, Widevine/FairPlay hardware DRM, and server-signed moving watermarks dramatically raise piracy cost and guarantee traceability, but no software can stop an external physical camera filming a screen.

---

## 5. RBAC & Resource Ownership Matrix

| Capability | `SUPER_ADMIN` | `ADMIN` | `INSTRUCTOR` | `ASSISTANT` | `STUDENT` |
|---|---|---|---|---|---|
| Manage platform settings & `security_policies` | Full | Read | None | None | None |
| Provision admins & instructors | Full | None | None | None | None |
| Approve/reject students & verify payments | Full | Full | None | None | Submit own payment |
| Grant/revoke course enrollments | Full | Full | Read own courses only | Read if `VIEW_ENROLLMENTS` | Read own only |
| View & resolve `security_alerts` / reset devices | Full | Full | None | None | Read own device status |
| Ban / suspend students | Full | Full (unban: `SUPER_ADMIN`) | None | None | None |
| CRUD courses, sections, lessons, videos, PDFs | Full | Full | **Own courses only** | **Delegated instructor scopes only** | Read `ACTIVE` enrolled only |
| Request video playback / offline license | None | None | Preview own asset | None | **Gates 1 + 2 + 3 only** |
| Read `audit_logs` | Full | Full | None | None | None |

---

## 6. Server-Generated Dynamic Watermark Metadata

When `VideoModule` or `OfflineLicensesModule` authorizes playback, the backend builds and signs the watermark envelope using `WATERMARK_SIGNING_SECRET` (HMAC-SHA256):
```json
{
  "displayName": "أحمد محمد علي",
  "maskedPhone": "+20 *** *** 4821",
  "studentCode": "STU-000123",
  "sessionTag": "SES-8F3A9C",
  "issuedAt": "2026-12-19T03:00:00.000Z",
  "expiresAt": "2026-12-26T03:00:00.000Z",
  "signature": "hmac_sha256_hex..."
}
```
The mobile client renders this verified payload offline without network polling and never generates or overrides identity fields locally.

---

## 7. Phase 1 Automated Security & Integration Test Matrix (Prompt 1 §12)

Phase 1 will not be considered complete until automated Jest unit + PostgreSQL/Redis integration tests pass for all 14 mandatory scenarios:

1. **Student registration** creates `PENDING` account + `student_profiles` + `STUDENT` role and rejects duplicate phone/email.
2. **Pending account restrictions** block login/course content/video authorization with `AUTH_ACCOUNT_PENDING`.
3. **Login & refresh token rotation** rotates tokens transactionally and revokes the entire `family_id` upon refresh token reuse.
4. **RBAC enforcement** blocks `STUDENT`, `INSTRUCTOR`, and `ASSISTANT` from admin/security endpoints (`403 AUTH_FORBIDDEN_ROLE`).
5. **Instructor ownership isolation** prevents Instructor B from reading, updating, deleting, uploading videos to, or viewing enrollments of Instructor A's courses (`403 AUTH_FORBIDDEN_OWNERSHIP`).
6. **Course-specific enrollment approval** verifies approving a student account unlocks zero courses until an explicit `ACTIVE` enrollment is created, and approving Course A does not unlock Course B.
7. **Single-device registration** binds the first verified installation and enforces the partial unique DB constraint under concurrent logins.
8. **Second-device detection** denies unrecognized login, preserves original active binding, creates `OPEN` `security_alerts` (`SECOND_DEVICE`), records IP/model/OS/risk score, and enqueues admin alert dispatch.
9. **Reinstall suspicion classification** detects same-model/same-platform/passing-attestation reinstall signals as `REINSTALL` (not auto-banned under default `HOLD_FOR_ADMIN_APPROVAL`).
10. **Strict Auto-Ban mode** (`STRICT_AUTO_BAN`) automatically sets `users.status = 'BANNED'`, revokes tokens/licenses, and creates audited alert records.
11. **Admin device reset (`APPROVE_AND_RESET_DEVICE`)** revokes old binding/tokens/licenses, appends `admin_actions` & `audit_logs`, and allows binding the new installation.
12. **Permanent ban (`PERMANENTLY_BAN`)** immediately blocks existing access tokens via Redis revocation cache, blocks refresh, and denies all future video/offline licensing.
13. **Revoked / expired enrollment access** immediately denies online playback, heartbeat continuation, PDF access, and offline license issuance/renewal.
14. **Unauthorized video licensing & audit log immutability** verifies every security/admin decision produces an append-only `audit_logs` record and never leaks DRM provider secrets in any response.
