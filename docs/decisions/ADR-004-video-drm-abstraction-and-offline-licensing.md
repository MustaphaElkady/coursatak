# ADR-004: Provider-Agnostic Video DRM Port & Offline License Lifecycle

- **Status:** Proposed (Awaiting Approval)
- **Date:** 2026-12-19
- **Phase:** Phase 1 — Backend Foundation (Integration in Phase 4)

## Context

The platform will evaluate **VdoCipher** first via a real-device proof-of-concept before locking a long-term vendor contract, and must retain the ability to switch DRM providers (e.g., Bunny Enterprise DRM or custom Widevine/FairPlay) without rewriting core business logic, database schema, or REST endpoints.

## Decision

### 1. Hexagonal DRM Provider Abstraction (`integrations/drm-provider`)
Define a strict `DrmProviderPort` TypeScript interface injected via NestJS DI token (`DRM_PROVIDER_PORT`):
- `createUploadAuthorization(input)` — Returns short-lived, direct-to-provider upload credentials/URL for the web dashboard (no provider secret ever touches browser or mobile).
- `getAssetStatus(providerAssetId)` — Polls or verifies transcoding/encryption readiness (`UPLOADING`, `PROCESSING`, `READY`, `FAILED`).
- `issueOnlinePlaybackAuth(input)` — Generates short-lived (`<= 5m` OTP / playback token) scoped to `videoAsset`, `studentId`, `sessionId`, and signed watermark payload.
- `issueOfflineLicenseAuth(input)` — Generates persistent offline DRM license authorization scoped to `videoAsset`, `studentId`, `deviceBindingId`, `rentalDurationSeconds` (default `604800` = 7 days), and signed watermark metadata.
- `revokeLicense(providerLicenseId)` — Signals provider-side license revocation where supported by the vendor API.
- `deleteAsset(providerAssetId)` — Removes remote video asset when archived/purged by authorized staff.

**Phase 1 Adapter**: Implement `PlaceholderDrmAdapter` that fulfills the full interface contract deterministically (signed opaque placeholder tokens with explicit `provider: 'PLACEHOLDER'`, structured metadata, and realistic state transitions) and refuses to run if `ALLOW_PLACEHOLDER_DRM !== 'true'` in `NODE_ENV=production`. Phase 4 adds `VdoCipherDrmAdapter` behind the exact same interface.

### 2. Offline License State Machine
Persist every offline license in `offline_licenses` linked to `(student_id, lesson_id, device_binding_id)` with explicit lifecycle states:
```text
REQUESTED -> VALIDATING -> ISSUED -> DOWNLOADED -> ACTIVE
                 |                                   |--> EXPIRED (rental elapsed)
                 +-> DENIED                          +--> REVOCATION_PENDING -> REVOKED (on reconnect / online revoke)
```
- **Online revocation**: Immediately sets `revoked_at`, updates status to `REVOCATION_PENDING` (or `REVOKED` if provider confirms online invalidation), and blocks any future renewal or new license issuance.
- **Honest offline limitation**: A phone with no internet connectivity cannot receive a push revocation command; local playback stops automatically at `expires_at` (7-day default, configurable via `security_policies.default_offline_license_days` and per-course override) or immediately upon reconnect when the mobile app calls `POST /api/v1/offline-licenses/sync` and deletes revoked local entitlements.

### 3. Server-Verified Watermark Payload
Every online playback authorization and offline license issuance embeds a **backend-generated, HMAC-signed watermark metadata object**:
- `displayName` (student full name)
- `maskedPhone` (e.g., `+20 *** *** 1234` by default; full phone only if explicitly enabled by platform policy)
- `studentCode` (human-readable `STU-000123`)
- `sessionId` or `licenseId`
- `issuedAt` / `expiresAt`
Clients never supply their own watermark text.

## Consequences

- **Positive**: Phase 1 delivers complete, testable entitlement, session, offline-license, and watermark authorization flows; Phase 4 plugs VdoCipher into one isolated adapter without touching controllers, guards, or DB tables.
- **Trade-off**: Vendor-specific fields (e.g., VdoCipher `otp` + `playbackInfo`) are carried in a strongly-typed `providerPayload` field inside the stable API response envelope.
