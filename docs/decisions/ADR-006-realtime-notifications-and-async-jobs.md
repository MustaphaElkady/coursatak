# ADR-006: Persist-Before-Dispatch Notifications, BullMQ & WebSocket Alerts

- **Status:** Proposed (Awaiting Approval)
- **Date:** 2026-12-19
- **Phase:** Phase 1 — Backend Foundation

## Context

When a second-device attempt or integrity failure occurs, administrators must receive real-time alerts in the Phase 2 Security Center, and the platform must reliably send push/email notifications for account approvals, enrollment grants, and security incidents — without ever losing an alert if Redis, WebSockets, or an external email/push provider is temporarily unavailable.

## Decision

1. **Persist-Before-Dispatch Invariant**:
   - Security alerts (`security_alerts`), admin actions (`admin_actions`), audit entries (`audit_logs`), and persistent user notifications (`notifications`) are always committed to PostgreSQL **first** inside the originating transaction.
   - Only after transaction commit is an asynchronous BullMQ job enqueued to deliver real-time WebSocket broadcasts and external channel notifications (email / push).
   - If Redis/BullMQ enqueue fails transiently, the database record still exists and is immediately visible via REST polling and a reconciliation sweep job.
2. **BullMQ Queues (`src/jobs/`)**:
   - `security-alerts-dispatch`: High-priority delivery of new/updated security alerts to connected admin WebSocket clients + urgent email/push hooks (exponential backoff, 5 attempts, dead-letter logging).
   - `notifications-dispatch`: General student/admin notifications (approval granted, enrollment expiring, password reset) through pluggable `PushProviderPort` and `EmailProviderPort` adapters.
   - `entitlement-maintenance`: Scheduled recurring jobs to transition expired `enrollments` (`ACTIVE -> EXPIRED`), expire elapsed `offline_licenses` (`ACTIVE -> EXPIRED`), and prune stale expired `refresh_tokens`.
3. **Real-Time Admin Delivery (WebSockets)**:
   - NestJS WebSocket Gateway (`/ws/security` and `/ws/notifications`) using Socket.IO with Redis Pub/Sub adapter (horizontally scalable across multiple API instances).
   - Connection handshake authenticates the JWT access token, verifies `ACTIVE` user status, and joins role-scoped rooms:
     - `admins:security` (strictly `SUPER_ADMIN` and `ADMIN` roles) — receives `security.alert.created`, `security.alert.resolved`, and live `openAlertCount`.
     - `user:<userId>` — receives personal `notification.created` events.
   - WebSockets are **read-only push notifications**; all state-changing admin actions (`APPROVE_AND_RESET_DEVICE`, `KEEP_BLOCKED`, `PERMANENTLY_BAN`) go strictly over audited, rate-limited REST endpoints.

## Consequences

- **Positive**: Zero silent alert loss; decoupled slow I/O (email/push) from auth/login latency; multi-instance ready via Redis adapter.
- **Trade-off**: Requires Redis in local dev and production (already part of the mandatory stack).
