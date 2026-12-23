# Phase 2 Architecture — Arabic RTL Admin & Instructor Web Dashboard (`apps/web`)

- **Framework:** Next.js 15 App Router, React 19, TypeScript, Tailwind CSS
- **State & Forms:** TanStack React Query v5, React Hook Form, Zod
- **UI & Accessibility:** Radix UI primitives (`Dialog`, `Tabs`, `Switch`) with native logical RTL spacing (`ms-*`, `me-*`, `ps-*`, `pe-*`, `start-*`, `end-*`)
- **Localization:** Arabic default (`ar`, `dir="rtl"`), English (`en`, `dir="ltr"`) switcher ready via [locale-context.tsx](../../apps/web/src/localization/locale-context.tsx)
- **Authoritative Data Source:** NestJS Phase 1 API (`/api/v1`) — zero duplicated database or client-side business rules.

---

## 1. Secure BFF Session & Role-Based Routing

To keep access and refresh tokens out of `localStorage` and provide seamless server-side route protection:

1. **HttpOnly Cookie Auth BFF (`apps/web/src/app/api/auth/*`)**:
   - `POST /api/auth/login` calls NestJS `POST /api/v1/auth/login`, rejects `STUDENT`-only accounts (`403`), and stores `accessToken`, `refreshToken`, and `roles` in `HttpOnly; SameSite=Lax` cookies.
   - `GET /api/auth/me` validates the session and transparently rotates refresh tokens on `401`.
   - `POST /api/auth/logout` revokes the upstream NestJS refresh family and clears cookies.
   - `GET /api/auth/ws-token` provides the authenticated short-lived JWT strictly to establish the live Socket.IO `/ws/security` channel.
2. **Authenticated API Proxy (`apps/web/src/app/api/proxy/[...path]/route.ts`)**:
   - Forwards all browser React Query calls to `${API_INTERNAL_URL}/<path>` with `Authorization: Bearer <accessToken>` and automatic single-retry refresh rotation.
3. **Server-Side Route Protection (`apps/web/src/middleware.ts`)**:
   - `/admin/*` restricted to `SUPER_ADMIN` and `ADMIN`.
   - `/instructor/*` restricted to `INSTRUCTOR`, `ASSISTANT` (and admins).
   - Unauthenticated visitors redirected to `/auth/login`; NestJS backend authorization remains mandatory on every API call.

---

## 2. Implemented Portals & Feature Modules

### Admin & Super Admin Portal (`/admin/*`)
| Route | Feature | Backend Endpoints Consumed |
|---|---|---|
| `/admin` | Platform Overview KPIs, 14-day RTL Enrollment Trends, Recent Registrations & Incidents | `GET /admin/overview` |
| `/admin/approvals` | Pending Student Registrations, Manual Payment Verification, Course-Specific Grant Modal | `GET /approvals/pending-students`, `POST /approvals/students/:id/{approve,reject}`, `GET /payments`, `PATCH /payments/:id/verify` |
| `/admin/students` & `/admin/students/[id]` | Searchable Directory & Full Student Profile (Enrollments, Payments, Devices, Security History, Suspend/Ban/Unban) | `GET /students`, `GET /students/:id`, `PATCH /users/:id/status`, `POST /devices/:id/revoke` |
| `/admin/security-alerts` | Real-Time Security Center (`Socket.IO /ws/security`), Existing vs Attempted Device Inspector, 3 Audited Actions, Policy Mode Toggle | `GET /security-alerts`, `GET /security-alerts/:id`, `POST /security-alerts/:id/actions/{approve-reset,keep-blocked,permanently-ban}`, `PATCH /settings/security-policy` |
| `/admin/devices` | Bound Device Bindings Directory & Audited Revocation | `GET /devices`, `POST /devices/:id/revoke` |
| `/admin/instructors` | Instructor Provisioning, Activation/Deactivation, Course Counts | `GET /instructors`, `POST /instructors`, `PATCH /instructors/:id/status` |
| `/admin/subjects` | Multi-Subject Management (Chemistry + unlimited future subjects) | `GET/POST/PATCH /subjects` |
| `/admin/courses` & `/admin/courses/[id]` | Course Publishing/Archiving + Curriculum Studio (Sections, Lessons, Atomic Reorder, Video Linking, Pre-Signed S3 PDF & Thumbnail Uploads) | `GET/POST/PATCH /courses`, `/sections`, `/lessons`, `/materials`, `/documents/:id/access-url`, `/thumbnail` |
| `/admin/enrollments` | Direct Course-Specific Grants, Approvals, Immediate Revocation & Transition History | `GET/POST /enrollments`, `/approve`, `/revoke`, `/history` |
| `/admin/audit-logs` | Cursor-Paginated Append-Only Audit Trail Inspector | `GET /audit-logs` |
| `/admin/settings` | Global Security Policy & Platform Identity Settings | `GET/PATCH /settings/security-policy`, `GET /settings/platform` |

### Instructor & Delegated Assistant Portal (`/instructor/*`)
| Route | Feature | Backend Endpoints Consumed |
|---|---|---|
| `/instructor` | Instructor Overview KPIs & Per-Course Engagement Table | `GET /instructors/me/overview` |
| `/instructor/courses` & `/instructor/courses/[id]` | Strictly Own Courses, Sections, Lessons, PDFs & Thumbnails | `GET /courses?mineOnly=true`, Course Studio endpoints |
| `/instructor/uploads` | Server-Authorized DRM Video Uploads (Progress Bar + Processing Sync, zero browser DRM secrets) | `POST /video/assets/upload-authorization`, `POST /video/assets/:id/complete-upload`, `GET /video/assets`, `GET /video/assets/:id/status` |
| `/instructor/enrollments` | Strictly Own Courses Enrolled Students Overview | `GET /enrollments` (ownership-scoped by backend) |
| `/instructor/profile` | Profile Editor & Delegated Assistants Overview | `GET /auth/me`, `PATCH /instructors/:id`, `GET /instructors/:id/assistants` |
