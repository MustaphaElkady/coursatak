# Architecture Decision Records (ADRs)

This directory contains the finalized pre-implementation architecture decisions for the **Multi-Instructor Arabic EdTech Platform (Coursatak)** prior to Phase 1 coding.

| ADR | Title | Status | Scope |
|---|---|---|---|
| [ADR-001](./ADR-001-monorepo-and-tooling.md) | Monorepo Structure, Stack & Local Runtime Strategy | Accepted (Implemented) | Repository, NestJS, Docker, CI |
| [ADR-002](./ADR-002-three-gate-authorization-and-rbac.md) | Three-Gate Entitlement Model, RBAC & Resource Ownership | Accepted (Implemented) | Auth, RBAC, Enrollment, Video |
| [ADR-003](./ADR-003-device-binding-and-attestation.md) | Cryptographic Installation Identity, Single-Device Binding & Risk Engine | Accepted (Implemented) | Devices, Security Alerts, Policies |
| [ADR-004](./ADR-004-video-drm-abstraction-and-offline-licensing.md) | Provider-Agnostic Video DRM Port & Offline License Lifecycle | Accepted (Implemented) | Video, Offline Licenses, Watermark |
| [ADR-005](./ADR-005-database-conventions-and-bilingual-model.md) | PostgreSQL & Prisma Schema Conventions, Constraints & Arabic-First Model | Accepted (Implemented) | Database, Prisma, Indexing |
| [ADR-006](./ADR-006-realtime-notifications-and-async-jobs.md) | Persist-Before-Dispatch Notifications, BullMQ & WebSocket Alerts | Accepted (Implemented) | Notifications, Redis, BullMQ |
| [ADR-007](./ADR-007-instructor-tablet-recording-and-auto-upload.md) | Instructor Tablet Screen-Recording, Auto-Compression & Resumable Auto-Upload Studio | Accepted (Phase 5) | Mobile Instructor Studio, MediaProjection, ReplayKit, VdoCipher Upload |

## Change Control

Any breaking architectural deviation from an accepted ADR requires a superseding ADR before code changes are merged.
