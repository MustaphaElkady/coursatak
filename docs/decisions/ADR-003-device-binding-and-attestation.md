# ADR-003: Cryptographic Installation Identity, Single-Device Binding & Risk Engine

- **Status:** Proposed (Awaiting Approval)
- **Date:** 2026-12-19
- **Phase:** Phase 1 — Backend Foundation

## Context

Account sharing is the primary commercial threat to Arabic university EdTech platforms. However, hardware fingerprints alone are unreliable on modern Android/iOS due to OS privacy restrictions, app reinstalls, OS upgrades, and device repairs. Auto-banning on every signal drift produces false positives and high support load.

## Decision

### 1. Cryptographic Installation Identity (Not Fingerprint-Only)
Each mobile app installation generates:
- `app_instance_id` (UUID generated once per installation and stored in Android Keystore / iOS Keychain).
- An asymmetric **installation keypair** (ECDSA P-256 or Ed25519) whose private key never leaves hardware-backed secure storage; the **public key (`public_key_pem` / JWK)** is registered with the backend during binding.
- `device_id_hash`: Server-computed HMAC-SHA256 of normalized client device signals (salted with a server-only pepper — never trusting a raw client hash as authoritative hardware identity).
- **Platform Attestation Integration Points**:
  - `AttestationVerifierPort` interface in `DevicesModule`.
  - Android Play Integrity adapter contract (`PLAY_INTEGRITY_VERIFIED`, `PLAY_INTEGRITY_BASIC`, `PLAY_INTEGRITY_FAILED`, `UNVERIFIED`).
  - Apple App Attest / DeviceCheck adapter contract (`APP_ATTEST_VERIFIED`, `DEVICE_CHECK_VERIFIED`, `ATTESTATION_FAILED`, `UNVERIFIED`).
  - In Phase 1, provide a strict `VerificationStrategy` supporting real Google/Apple verifier configuration in production and a deterministic test/mock verifier strictly gated to `NODE_ENV=test|development` (forbidden in production via startup guard).

### 2. Strict Single-Device Database Invariant
- Enforced at the PostgreSQL level via a **partial unique index**:
  ```sql
  CREATE UNIQUE INDEX device_bindings_one_active_per_student_uidx
    ON device_bindings (student_id)
    WHERE status = 'ACTIVE';
  ```
- Under concurrent first-login requests, PostgreSQL guarantees at most one `ACTIVE` binding can ever exist per student.

### 3. Binding & Second-Device Evaluation Flow
1. **First login of an `ACTIVE` student** (no existing `ACTIVE` binding):
   - Verify attestation payload (according to active `security_policies`).
   - Verify proof-of-possession signature for `public_key` over a server-issued challenge/nonce (or login payload + timestamp within skew window).
   - Create `device_bindings` (`status = 'ACTIVE'`), bind the refresh token family to `device_binding_id`, and emit an audit log.
2. **Subsequent login from the bound installation**:
   - Match `student_id` + `app_instance_id` + verify cryptographic signature against stored `public_key` + check `status === 'ACTIVE'`.
   - Update `last_seen_at`, `os_version` (if upgraded cleanly), and `last_ip_address`.
3. **Login attempt from an unrecognized installation** (active binding exists, `app_instance_id` or `public_key` differs):
   - **Never** overwrite or auto-revoke the existing `ACTIVE` binding.
   - **Evaluate risk signals** server-side and classify `event_type`:
     - `REINSTALL`: Same `platform`, same `device_model`, matching or closely matching `device_id_hash` / vendor signal, passing platform attestation, and clean IP/region history (lower risk score, e.g., `35–55`, flagged as *possible reinstall*).
     - `SECOND_DEVICE`: Different `platform`, different `device_model`, divergent `device_id_hash`, or concurrent active session on the original device (high risk score, e.g., `70–95`).
     - `INTEGRITY_FAILURE`: Failed Play Integrity / App Attest, root/jailbreak/tamper indicator, or invalid signature on an existing installation (critical risk score, e.g., `85–100`).
   - **Apply active `SecurityPolicies.device_security_mode`**:
     - `HOLD_FOR_ADMIN_APPROVAL` (**default**): Deny login (`403 DEVICE_UNRECOGNIZED_HOLD`), block new video/offline license issuance if policy specifies freeze-on-alert (configurable), persist `security_alerts` (`status = 'OPEN'`), write `audit_logs`, and dispatch real-time admin alert via BullMQ + WebSocket.
     - `STRICT_AUTO_BAN`: Immediately set `users.status = 'BANNED'`, revoke all active refresh tokens, mark active `offline_licenses` as `REVOCATION_PENDING`, persist `security_alerts` (`status = 'BANNED'`, resolution note explaining automated policy trigger), write `audit_logs`, and notify admins.

### 4. Three Audited Admin Resolution Actions
Every resolution endpoint requires `SUPER_ADMIN` or `ADMIN` permission and a mandatory `reason` (`resolution_note`), executed inside a single database transaction:
1. **`APPROVE_AND_RESET_DEVICE`**:
   - Revoke old `ACTIVE` binding (`status = 'REVOKED'`, `revoked_at = NOW()`).
   - Revoke all active refresh tokens and active playback sessions for the old binding.
   - Transition old binding's `ACTIVE`/`DOWNLOADED` offline licenses to `REVOCATION_PENDING` (and invoke DRM provider revocation hook where supported).
   - Mark the `security_alerts` row `APPROVED` (with `admin_id`, `resolved_at`, `resolution_note`) — allowing the student's next verified login to bind the new device cleanly (or registering the verified pending device metadata directly if challenge-verified).
   - Append immutable rows to `admin_actions` and `audit_logs`.
2. **`KEEP_BLOCKED`**:
   - Preserve the existing `ACTIVE` device binding untouched.
   - Record/block the attempted installation fingerprint/instance ID so repeat attempts remain denied.
   - Mark the alert `BLOCKED` and append immutable `admin_actions` + `audit_logs`.
3. **`PERMANENTLY_BAN`**:
   - Set `users.status = 'BANNED'`.
   - Revoke all refresh tokens, mark active bindings `BLOCKED`, end active playback sessions, mark active offline licenses `REVOCATION_PENDING`, and invalidate Redis auth cache immediately.
   - Mark the alert `BANNED` and append immutable `admin_actions` + `audit_logs`.

## Consequences

- **Positive**: Strong cryptographic device proof without relying on spoofable hardware fingerprints; legitimate reinstalls are distinguished from high-confidence account sharing; database constraint prevents binding race conditions.
- **Trade-off**: Mobile client (Phase 3) must implement hardware-backed keypair generation and request signing via native Kotlin/Swift channels.
