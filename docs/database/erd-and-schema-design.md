# Database Relationship Design & PostgreSQL Schema Specification

- **Database Engine:** PostgreSQL 16+
- **ORM & Migrations:** Prisma ORM + version-controlled SQL migrations (including custom partial indexes and `CHECK` constraints)
- **Conventions:** See [ADR-005](../decisions/ADR-005-database-conventions-and-bilingual-model.md) (`UUIDv7` PKs, lowercase `snake_case`, `TIMESTAMPTZ`, `TEXT`, `NUMERIC(12,2)`, mandatory FK indexes, append-only audit tables).

---

## 1. Entity-Relationship Diagram (ERD)

```mermaid
erDiagram
    users ||--o{ user_roles : "assigned"
    roles ||--o{ user_roles : "grants"
    users ||--o| student_profiles : "has_profile"
    users ||--o| instructors : "has_instructor_profile"
    users ||--o{ refresh_tokens : "holds_sessions"
    users ||--o{ password_reset_tokens : "requests_reset"
    users ||--o{ notifications : "receives"
    users ||--o{ audit_logs : "performs_as_actor"

    instructors ||--o{ instructor_assistants : "delegates_to"
    users ||--o{ instructor_assistants : "assists"

    subjects ||--o{ courses : "classifies"
    instructors ||--o{ courses : "owns"
    courses ||--o{ course_sections : "contains"
    course_sections ||--o{ lessons : "contains"
    video_assets ||--o{ lessons : "attached_to"
    courses ||--o{ course_materials : "provides"
    lessons ||--o{ course_materials : "attaches"
    courses ||--o| course_thumbnails : "has_thumbnail"

    users ||--o{ enrollments : "enrolls_as_student"
    courses ||--o{ enrollments : "grants_access"
    enrollments ||--o{ enrollment_approvals : "reviewed_by"
    users ||--o{ enrollment_approvals : "decided_by_admin"
    enrollments ||--o{ enrollment_history : "tracks_transitions"
    users ||--o{ payment_records : "submitted_by_student"
    enrollments ||--o{ payment_records : "funds"

    users ||--o{ device_bindings : "binds_device"
    device_bindings ||--o{ refresh_tokens : "scopes_session"
    users ||--o{ security_alerts : "suspected_student"
    device_bindings ||--o{ security_alerts : "existing_binding"
    security_alerts ||--o{ admin_actions : "resolved_via"
    users ||--o{ admin_actions : "executed_by_admin"

    users ||--o{ offline_licenses : "licensed_to"
    lessons ||--o{ offline_licenses : "authorizes_lesson"
    device_bindings ||--o{ offline_licenses : "bound_to_device"
    users ||--o{ playback_sessions : "watches"
    lessons ||--o{ playback_sessions : "played_lesson"
    device_bindings ||--o{ playback_sessions : "played_on"
    playback_sessions ||--o{ watermark_events : "emits"
    users ||--o{ download_records : "downloads"
    lessons ||--o{ download_records : "downloaded_lesson"
    device_bindings ||--o{ download_records : "downloaded_on"
    users ||--o{ lesson_progress : "tracks_progress"
    lessons ||--o{ lesson_progress : "progress_for"
```

---

## 2. PostgreSQL Enum Types

All enums are created as native PostgreSQL types in lowercase `snake_case` names with `UPPER_SNAKE_CASE` values:

| Enum Name | Values |
|---|---|
| `user_status` | `PENDING`, `ACTIVE`, `SUSPENDED`, `BANNED`, `REJECTED` |
| `role_name` | `SUPER_ADMIN`, `ADMIN`, `INSTRUCTOR`, `ASSISTANT`, `STUDENT` |
| `instructor_status` | `ACTIVE`, `INACTIVE`, `SUSPENDED` |
| `course_status` | `DRAFT`, `PUBLISHED`, `ARCHIVED` |
| `course_material_type` | `PDF_NOTES`, `WORKSHEET`, `SLIDES`, `SOLUTION_KEY`, `OTHER` |
| `enrollment_status` | `PENDING`, `ACTIVE`, `EXPIRED`, `REVOKED`, `REJECTED` |
| `approval_decision` | `APPROVED`, `REJECTED`, `REVOKED` |
| `payment_verification_status` | `PENDING`, `VERIFIED`, `REJECTED`, `REFUNDED` |
| `device_platform` | `ANDROID`, `IOS` |
| `device_binding_status` | `ACTIVE`, `BLOCKED`, `REVOKED` |
| `attestation_status` | `VERIFIED_STRONG`, `VERIFIED_BASIC`, `FAILED`, `UNVERIFIED`, `NOT_APPLICABLE` |
| `security_alert_event_type` | `SECOND_DEVICE`, `REINSTALL`, `INTEGRITY_FAILURE`, `TOKEN_REUSE`, `DUPLICATE_SESSION` |
| `security_alert_status` | `OPEN`, `APPROVED`, `BLOCKED`, `BANNED`, `DISMISSED` |
| `admin_security_action` | `APPROVE_AND_RESET_DEVICE`, `KEEP_BLOCKED`, `PERMANENTLY_BAN` |
| `device_security_mode` | `HOLD_FOR_ADMIN_APPROVAL`, `STRICT_AUTO_BAN` |
| `video_provider` | `PLACEHOLDER`, `VDOCIPHER`, `BUNNY_STREAM`, `CUSTOM_DRM` |
| `video_asset_status` | `UPLOADING`, `PROCESSING`, `READY`, `FAILED`, `ARCHIVED` |
| `offline_license_status` | `REQUESTED`, `VALIDATING`, `ISSUED`, `DENIED`, `DOWNLOADED`, `ACTIVE`, `EXPIRED`, `REVOCATION_PENDING`, `REVOKED` |
| `download_status` | `QUEUED`, `DOWNLOADING`, `COMPLETED`, `FAILED`, `DELETED`, `REVOKED` |
| `watermark_event_type` | `RENDERED`, `REPOSITIONED`, `CAPTURE_DETECTED`, `TAMPER_DETECTED` |
| `notification_type` | `ACCOUNT_APPROVED`, `ACCOUNT_REJECTED`, `ENROLLMENT_APPROVED`, `ENROLLMENT_REVOKED`, `ENROLLMENT_EXPIRING`, `SECURITY_ALERT`, `DEVICE_RESET`, `SYSTEM_ANNOUNCEMENT` |

---

## 3. Domain Tables & Column Specifications (31 Tables)

Every table uses `id UUID PRIMARY KEY` (UUIDv7) and UTC `TIMESTAMPTZ` columns (`created_at`, `updated_at` on mutable entities).

### 3.1 Identity & Authorization (7 Tables)

#### 1. `users`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK (UUIDv7) |
| `full_name` | `text` | `NOT NULL` |
| `phone` | `text` | `NOT NULL` (E.164 normalized); partial unique index `WHERE deleted_at IS NULL` |
| `email` | `text` | Nullable; partial unique index on `lower(email)` `WHERE email IS NOT NULL AND deleted_at IS NULL` |
| `password_hash` | `text` | `NOT NULL` (Argon2id) |
| `status` | `user_status` | `NOT NULL DEFAULT 'PENDING'` |
| `status_reason` | `text` | Nullable (rejection/suspension/ban reason) |
| `approved_by_id` | `uuid` | Nullable FK -> `users(id)` `ON DELETE SET NULL` |
| `approved_at` | `timestamptz` | Nullable |
| `last_login_at` | `timestamptz` | Nullable |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `deleted_at` | `timestamptz` | Nullable (soft delete) |

**Indexes:** `users_active_phone_uidx`, `users_active_email_uidx`, `users_pending_idx` (`(created_at ASC) WHERE status = 'PENDING' AND deleted_at IS NULL`), `users_status_created_idx` (`(status, created_at DESC)`), `users_approved_by_id_idx`.

#### 2. `roles`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `name` | `role_name` | `NOT NULL UNIQUE` |
| `description` | `text` | Nullable |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

#### 3. `user_roles`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `user_id` | `uuid` | `NOT NULL` FK -> `users(id)` `ON DELETE CASCADE` |
| `role_id` | `uuid` | `NOT NULL` FK -> `roles(id)` `ON DELETE RESTRICT` |
| `assigned_by_id` | `uuid` | Nullable FK -> `users(id)` `ON DELETE SET NULL` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

**Constraints & Indexes:** `UNIQUE (user_id, role_id)`, index on `user_id`, index on `role_id`, index on `assigned_by_id`.

#### 4. `refresh_tokens`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `user_id` | `uuid` | `NOT NULL` FK -> `users(id)` `ON DELETE CASCADE` |
| `device_binding_id` | `uuid` | Nullable FK -> `device_bindings(id)` `ON DELETE SET NULL` (required for students) |
| `family_id` | `uuid` | `NOT NULL` (tracks rotation chain for reuse detection) |
| `token_hash` | `text` | `NOT NULL UNIQUE` (SHA-256 hex digest) |
| `replaced_by_id` | `uuid` | Nullable FK -> `refresh_tokens(id)` `ON DELETE SET NULL` |
| `ip_address` | `text` | Nullable |
| `user_agent` | `text` | Nullable |
| `expires_at` | `timestamptz` | `NOT NULL` |
| `revoked_at` | `timestamptz` | Nullable |
| `revoke_reason` | `text` | Nullable |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

**Indexes:** `refresh_tokens_user_active_idx` (`(user_id, expires_at DESC) WHERE revoked_at IS NULL`), `refresh_tokens_family_id_idx`, `refresh_tokens_device_binding_id_idx`, `refresh_tokens_expires_at_idx`.

#### 5. `password_reset_tokens`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `user_id` | `uuid` | `NOT NULL` FK -> `users(id)` `ON DELETE CASCADE` |
| `token_hash` | `text` | `NOT NULL UNIQUE` (SHA-256) |
| `expires_at` | `timestamptz` | `NOT NULL` |
| `used_at` | `timestamptz` | Nullable |
| `requested_ip` | `text` | Nullable |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

**Indexes:** `password_reset_tokens_user_id_idx`, `password_reset_tokens_expires_at_idx`.

#### 6. `student_profiles`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `user_id` | `uuid` | `NOT NULL UNIQUE` FK -> `users(id)` `ON DELETE CASCADE` |
| `student_code` | `text` | `NOT NULL UNIQUE` (human-readable `STU-000001` used in watermarks & admin search) |
| `university` | `text` | `NOT NULL` |
| `faculty` | `text` | Nullable |
| `academic_year` | `text` | `NOT NULL` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

**Indexes:** `student_profiles_user_id_uidx`, `student_profiles_student_code_uidx`, `student_profiles_university_idx`.

#### 7. `instructors` & `instructor_assistants`
**`instructors`**
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `user_id` | `uuid` | `NOT NULL UNIQUE` FK -> `users(id)` `ON DELETE CASCADE` |
| `display_name_ar` | `text` | `NOT NULL` |
| `display_name_en` | `text` | Nullable |
| `bio_ar` | `text` | Nullable |
| `bio_en` | `text` | Nullable |
| `specialization_ar` | `text` | `NOT NULL` |
| `specialization_en` | `text` | Nullable |
| `avatar_storage_key` | `text` | Nullable |
| `status` | `instructor_status` | `NOT NULL DEFAULT 'ACTIVE'` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

**`instructor_assistants`** (Explicit delegated permissions for `ASSISTANT` role — Prompt 1 §5)
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `instructor_id` | `uuid` | `NOT NULL` FK -> `instructors(id)` `ON DELETE CASCADE` |
| `assistant_user_id` | `uuid` | `NOT NULL` FK -> `users(id)` `ON DELETE CASCADE` |
| `permissions` | `jsonb` | `NOT NULL DEFAULT '[]'` (validated allowlist: `MANAGE_SECTIONS`, `MANAGE_LESSONS`, `MANAGE_MATERIALS`, `VIEW_ENROLLMENTS`) |
| `is_active` | `boolean` | `NOT NULL DEFAULT true` |
| `granted_by_id` | `uuid` | Nullable FK -> `users(id)` `ON DELETE SET NULL` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

**Constraints & Indexes:** `UNIQUE (instructor_id, assistant_user_id)`, indexes on `instructor_id`, `assistant_user_id`, `granted_by_id`.

---

### 3.2 Multi-Subject Course & Content Management (7 Tables)

#### 8. `subjects`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `name_ar` | `text` | `NOT NULL` |
| `name_en` | `text` | Nullable |
| `slug` | `text` | `NOT NULL UNIQUE` (e.g., `chemistry`) |
| `description_ar` | `text` | Nullable |
| `description_en` | `text` | Nullable |
| `is_active` | `boolean` | `NOT NULL DEFAULT true` |
| `sort_order` | `integer` | `NOT NULL DEFAULT 0 CHECK (sort_order >= 0)` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

#### 9. `courses`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `instructor_id` | `uuid` | `NOT NULL` FK -> `instructors(id)` `ON DELETE RESTRICT` |
| `subject_id` | `uuid` | `NOT NULL` FK -> `subjects(id)` `ON DELETE RESTRICT` |
| `title_ar` | `text` | `NOT NULL` |
| `title_en` | `text` | Nullable |
| `slug` | `text` | `NOT NULL UNIQUE` |
| `description_ar` | `text` | Nullable |
| `description_en` | `text` | Nullable |
| `academic_level` | `text` | Nullable (e.g., Year 1, Organic Chemistry) |
| `price_amount` | `numeric(12,2)` | `NOT NULL DEFAULT 0 CHECK (price_amount >= 0)` |
| `currency` | `text` | `NOT NULL DEFAULT 'EGP'` |
| `offline_license_days_override` | `integer` | Nullable `CHECK (offline_license_days_override IS NULL OR offline_license_days_override >= 1)` |
| `status` | `course_status` | `NOT NULL DEFAULT 'DRAFT'` |
| `published_at` | `timestamptz` | Nullable |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `deleted_at` | `timestamptz` | Nullable |

**Indexes:** `courses_instructor_status_idx` (`(instructor_id, status)`), `courses_subject_status_idx` (`(subject_id, status)`), `courses_published_idx` (`(created_at DESC) WHERE status = 'PUBLISHED' AND deleted_at IS NULL`).

#### 10. `course_sections`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `course_id` | `uuid` | `NOT NULL` FK -> `courses(id)` `ON DELETE CASCADE` |
| `title_ar` | `text` | `NOT NULL` |
| `title_en` | `text` | Nullable |
| `position` | `integer` | `NOT NULL CHECK (position >= 0)` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

**Constraints & Indexes:** `UNIQUE (course_id, position)` (deferrable or managed via reorder transaction), index on `(course_id, position)`.

#### 11. `lessons`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `section_id` | `uuid` | `NOT NULL` FK -> `course_sections(id)` `ON DELETE CASCADE` |
| `title_ar` | `text` | `NOT NULL` |
| `title_en` | `text` | Nullable |
| `description_ar` | `text` | Nullable |
| `description_en` | `text` | Nullable |
| `video_asset_id` | `uuid` | Nullable FK -> `video_assets(id)` `ON DELETE SET NULL` |
| `duration_seconds` | `integer` | `NOT NULL DEFAULT 0 CHECK (duration_seconds >= 0)` |
| `position` | `integer` | `NOT NULL CHECK (position >= 0)` |
| `is_published` | `boolean` | `NOT NULL DEFAULT false` |
| `allow_offline_download` | `boolean` | `NOT NULL DEFAULT true` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `deleted_at` | `timestamptz` | Nullable |

**Indexes:** `lessons_section_position_idx` (`(section_id, position)`), `lessons_video_asset_id_idx`.

#### 12. `course_materials`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `course_id` | `uuid` | `NOT NULL` FK -> `courses(id)` `ON DELETE CASCADE` |
| `lesson_id` | `uuid` | Nullable FK -> `lessons(id)` `ON DELETE SET NULL` |
| `title_ar` | `text` | `NOT NULL` |
| `title_en` | `text` | Nullable |
| `file_key` | `text` | `NOT NULL` (private S3 object key — never public URL) |
| `mime_type` | `text` | `NOT NULL` |
| `file_size_bytes` | `bigint` | `NOT NULL CHECK (file_size_bytes > 0)` |
| `type` | `course_material_type` | `NOT NULL DEFAULT 'PDF_NOTES'` |
| `allow_download` | `boolean` | `NOT NULL DEFAULT true` |
| `uploaded_by_id` | `uuid` | Nullable FK -> `users(id)` `ON DELETE SET NULL` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

**Indexes:** `course_materials_course_id_idx`, `course_materials_lesson_id_idx`, `course_materials_uploaded_by_id_idx`.

#### 13. `course_thumbnails`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `course_id` | `uuid` | `NOT NULL UNIQUE` FK -> `courses(id)` `ON DELETE CASCADE` |
| `storage_key` | `text` | `NOT NULL` |
| `mime_type` | `text` | `NOT NULL` |
| `width` | `integer` | Nullable `CHECK (width IS NULL OR width > 0)` |
| `height` | `integer` | Nullable `CHECK (height IS NULL OR height > 0)` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

#### 14. `lesson_progress` *(Blueprint §5.2 Academic Progress Readiness)*
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `student_id` | `uuid` | `NOT NULL` FK -> `users(id)` `ON DELETE CASCADE` |
| `lesson_id` | `uuid` | `NOT NULL` FK -> `lessons(id)` `ON DELETE CASCADE` |
| `last_position_seconds` | `integer` | `NOT NULL DEFAULT 0 CHECK (last_position_seconds >= 0)` |
| `completion_percentage` | `integer` | `NOT NULL DEFAULT 0 CHECK (completion_percentage BETWEEN 0 AND 100)` |
| `completed_at` | `timestamptz` | Nullable |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

**Constraints & Indexes:** `UNIQUE (student_id, lesson_id)`, indexes on `student_id`, `lesson_id`.

---

### 3.3 Enrollment, Payment & Approval (4 Tables)

#### 15. `enrollments`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `student_id` | `uuid` | `NOT NULL` FK -> `users(id)` `ON DELETE RESTRICT` |
| `course_id` | `uuid` | `NOT NULL` FK -> `courses(id)` `ON DELETE RESTRICT` |
| `status` | `enrollment_status` | `NOT NULL DEFAULT 'PENDING'` |
| `activated_at` | `timestamptz` | Nullable |
| `expires_at` | `timestamptz` | Nullable (NULL = no fixed expiry; non-null enforced by Gate 2) |
| `revoked_at` | `timestamptz` | Nullable |
| `revoke_reason` | `text` | Nullable |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

**Critical Constraints & Indexes:**
- Partial unique index: `enrollments_active_or_pending_uidx ON enrollments (student_id, course_id) WHERE status IN ('PENDING', 'ACTIVE')`
- Composite index: `enrollments_student_status_expires_idx ON enrollments (student_id, status, expires_at)` (Gate 2 hot path)
- Index: `enrollments_course_status_idx ON enrollments (course_id, status)`

#### 16. `enrollment_approvals`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `enrollment_id` | `uuid` | `NOT NULL` FK -> `enrollments(id)` `ON DELETE CASCADE` |
| `admin_id` | `uuid` | `NOT NULL` FK -> `users(id)` `ON DELETE RESTRICT` |
| `decision` | `approval_decision` | `NOT NULL` |
| `note` | `text` | Nullable |
| `decided_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

**Indexes:** `enrollment_approvals_enrollment_id_idx`, `enrollment_approvals_admin_id_idx`.

#### 17. `payment_records`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `student_id` | `uuid` | `NOT NULL` FK -> `users(id)` `ON DELETE RESTRICT` |
| `course_id` | `uuid` | Nullable FK -> `courses(id)` `ON DELETE SET NULL` |
| `enrollment_id` | `uuid` | Nullable FK -> `enrollments(id)` `ON DELETE SET NULL` |
| `amount` | `numeric(12,2)` | `NOT NULL CHECK (amount >= 0)` |
| `currency` | `text` | `NOT NULL DEFAULT 'EGP'` |
| `payment_method` | `text` | `NOT NULL` (e.g., `VODAFONE_CASH`, `INSTAPAY`, `BANK_TRANSFER`, `CENTER_CASH`) |
| `reference` | `text` | `NOT NULL` (transaction/receipt reference) |
| `receipt_storage_key` | `text` | Nullable (S3 key for uploaded receipt screenshot) |
| `verification_status` | `payment_verification_status` | `NOT NULL DEFAULT 'PENDING'` |
| `verified_by_id` | `uuid` | Nullable FK -> `users(id)` `ON DELETE SET NULL` |
| `verified_at` | `timestamptz` | Nullable |
| `verification_note` | `text` | Nullable |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

**Indexes:** `payment_records_student_id_idx`, `payment_records_enrollment_id_idx`, `payment_records_course_id_idx`, `payment_records_verified_by_id_idx`, `payment_records_pending_idx` (`(created_at ASC) WHERE verification_status = 'PENDING'`), `payment_records_reference_idx`.

#### 18. `enrollment_history` *(Append-Only)*
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `enrollment_id` | `uuid` | `NOT NULL` FK -> `enrollments(id)` `ON DELETE CASCADE` |
| `previous_status` | `enrollment_status` | Nullable (NULL on initial creation) |
| `new_status` | `enrollment_status` | `NOT NULL` |
| `changed_by_id` | `uuid` | Nullable FK -> `users(id)` `ON DELETE SET NULL` |
| `reason` | `text` | Nullable |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

**Indexes:** `enrollment_history_enrollment_created_idx` (`(enrollment_id, created_at DESC)`), `enrollment_history_changed_by_id_idx`.

---

### 3.4 Device Security & Alerts (2 Tables)

#### 19. `device_bindings`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `student_id` | `uuid` | `NOT NULL` FK -> `users(id)` `ON DELETE RESTRICT` |
| `device_id_hash` | `text` | `NOT NULL` (server-peppered HMAC-SHA256 of device signals) |
| `app_instance_id` | `text` | `NOT NULL` (installation-scoped UUID) |
| `public_key` | `text` | `NOT NULL` (ECDSA P-256 / Ed25519 public key PEM/JWK) |
| `platform` | `device_platform` | `NOT NULL` (`ANDROID` / `IOS`) |
| `device_manufacturer` | `text` | Nullable |
| `device_model` | `text` | `NOT NULL` |
| `os_version` | `text` | `NOT NULL` |
| `attestation_status` | `attestation_status` | `NOT NULL DEFAULT 'UNVERIFIED'` |
| `attestation_provider` | `text` | Nullable (`PLAY_INTEGRITY`, `APP_ATTEST`, `DEVICE_CHECK`) |
| `attestation_metadata` | `jsonb` | Nullable |
| `status` | `device_binding_status` | `NOT NULL DEFAULT 'ACTIVE'` |
| `first_bound_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `last_seen_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `last_ip_address` | `text` | Nullable |
| `revoked_at` | `timestamptz` | Nullable |
| `revoked_by_id` | `uuid` | Nullable FK -> `users(id)` `ON DELETE SET NULL` |
| `revoke_reason` | `text` | Nullable |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

**Critical Constraints & Indexes:**
- **Strict 1-active-device invariant:** `CREATE UNIQUE INDEX device_bindings_one_active_per_student_uidx ON device_bindings (student_id) WHERE status = 'ACTIVE';`
- `UNIQUE (student_id, app_instance_id)`
- Composite Gate 3 index: `device_bindings_student_instance_status_idx` (`(student_id, app_instance_id, status)`)
- Indexes on `revoked_by_id`, `device_id_hash`.

#### 20. `security_alerts`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `student_id` | `uuid` | `NOT NULL` FK -> `users(id)` `ON DELETE RESTRICT` |
| `existing_binding_id` | `uuid` | Nullable FK -> `device_bindings(id)` `ON DELETE SET NULL` |
| `attempted_app_instance_id` | `text` | Nullable |
| `attempted_device_fingerprint` | `text` | `NOT NULL` (server-computed hash) |
| `attempted_public_key` | `text` | Nullable |
| `platform` | `device_platform` | Nullable |
| `device_manufacturer` | `text` | Nullable |
| `device_model` | `text` | Nullable |
| `os_version` | `text` | Nullable |
| `ip_address` | `text` | `NOT NULL` |
| `country_code` | `text` | Nullable (IP geo estimate if available) |
| `attestation_status` | `attestation_status` | `NOT NULL DEFAULT 'UNVERIFIED'` |
| `event_type` | `security_alert_event_type` | `NOT NULL` |
| `risk_score` | `integer` | `NOT NULL CHECK (risk_score BETWEEN 0 AND 100)` |
| `risk_signals` | `jsonb` | `NOT NULL DEFAULT '{}'` (structured breakdown of reinstall vs second-device heuristic) |
| `status` | `security_alert_status` | `NOT NULL DEFAULT 'OPEN'` |
| `admin_id` | `uuid` | Nullable FK -> `users(id)` `ON DELETE SET NULL` |
| `resolution_note` | `text` | Nullable |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `resolved_at` | `timestamptz` | Nullable |

**Indexes:**
- Hot partial index: `security_alerts_open_created_idx ON security_alerts (created_at DESC, id DESC) WHERE status = 'OPEN'`
- `security_alerts_student_created_idx` (`(student_id, created_at DESC)`)
- `security_alerts_existing_binding_id_idx`, `security_alerts_admin_id_idx`, `security_alerts_status_created_idx` (`(status, created_at DESC, id DESC)`).

---

### 3.5 Video Assets, Offline DRM Licenses & Playback Telemetry (5 Tables)

#### 21. `video_assets`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `instructor_id` | `uuid` | `NOT NULL` FK -> `instructors(id)` `ON DELETE RESTRICT` |
| `provider` | `video_provider` | `NOT NULL DEFAULT 'PLACEHOLDER'` |
| `provider_asset_id` | `text` | `NOT NULL` |
| `title` | `text` | `NOT NULL` |
| `duration_seconds` | `integer` | Nullable `CHECK (duration_seconds IS NULL OR duration_seconds >= 0)` |
| `status` | `video_asset_status` | `NOT NULL DEFAULT 'UPLOADING'` |
| `provider_metadata` | `jsonb` | `NOT NULL DEFAULT '{}'` (non-secret status/tracks metadata) |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

**Constraints & Indexes:** `UNIQUE (provider, provider_asset_id)`, index on `instructor_id`, index on `status`.

#### 22. `offline_licenses`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `student_id` | `uuid` | `NOT NULL` FK -> `users(id)` `ON DELETE RESTRICT` |
| `lesson_id` | `uuid` | `NOT NULL` FK -> `lessons(id)` `ON DELETE RESTRICT` |
| `device_binding_id` | `uuid` | `NOT NULL` FK -> `device_bindings(id)` `ON DELETE RESTRICT` |
| `video_asset_id` | `uuid` | `NOT NULL` FK -> `video_assets(id)` `ON DELETE RESTRICT` |
| `provider` | `video_provider` | `NOT NULL` |
| `provider_license_id` | `text` | Nullable (assigned on `ISSUED`) |
| `status` | `offline_license_status` | `NOT NULL DEFAULT 'REQUESTED'` |
| `watermark_payload` | `jsonb` | `NOT NULL` (server-signed identity snapshot) |
| `issued_at` | `timestamptz` | Nullable |
| `expires_at` | `timestamptz` | `NOT NULL` |
| `revoked_at` | `timestamptz` | Nullable |
| `revoke_reason` | `text` | Nullable |
| `last_synced_at` | `timestamptz` | Nullable |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

**Indexes:** `offline_licenses_student_device_status_idx` (`(student_id, device_binding_id, status)`), `offline_licenses_lesson_id_idx`, `offline_licenses_device_binding_id_idx`, `offline_licenses_video_asset_id_idx`, `offline_licenses_expiring_idx` (`(expires_at ASC) WHERE status IN ('ISSUED', 'DOWNLOADED', 'ACTIVE')`).

#### 23. `playback_sessions`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `student_id` | `uuid` | `NOT NULL` FK -> `users(id)` `ON DELETE RESTRICT` |
| `lesson_id` | `uuid` | `NOT NULL` FK -> `lessons(id)` `ON DELETE RESTRICT` |
| `device_binding_id` | `uuid` | `NOT NULL` FK -> `device_bindings(id)` `ON DELETE RESTRICT` |
| `is_offline` | `boolean` | `NOT NULL DEFAULT false` |
| `offline_license_id` | `uuid` | Nullable FK -> `offline_licenses(id)` `ON DELETE SET NULL` |
| `ip_address` | `text` | Nullable |
| `watermark_session_tag` | `text` | `NOT NULL` |
| `started_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `last_heartbeat_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `ended_at` | `timestamptz` | Nullable |
| `termination_reason` | `text` | Nullable (`USER_STOPPED`, `DUPLICATE_SESSION`, `ACCOUNT_REVOKED`, `ENROLLMENT_REVOKED`) |

**Indexes:** `playback_sessions_student_active_idx` (`(student_id, started_at DESC) WHERE ended_at IS NULL`), `playback_sessions_lesson_id_idx`, `playback_sessions_device_binding_id_idx`, `playback_sessions_offline_license_id_idx`.

#### 24. `download_records`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `student_id` | `uuid` | `NOT NULL` FK -> `users(id)` `ON DELETE RESTRICT` |
| `lesson_id` | `uuid` | `NOT NULL` FK -> `lessons(id)` `ON DELETE RESTRICT` |
| `device_binding_id` | `uuid` | `NOT NULL` FK -> `device_bindings(id)` `ON DELETE RESTRICT` |
| `offline_license_id` | `uuid` | Nullable FK -> `offline_licenses(id)` `ON DELETE SET NULL` |
| `status` | `download_status` | `NOT NULL DEFAULT 'QUEUED'` |
| `file_size_bytes` | `bigint` | Nullable `CHECK (file_size_bytes IS NULL OR file_size_bytes >= 0)` |
| `downloaded_at` | `timestamptz` | Nullable |
| `deleted_at` | `timestamptz` | Nullable |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

**Indexes:** `download_records_student_device_idx` (`(student_id, device_binding_id, status)`), `download_records_lesson_id_idx`, `download_records_offline_license_id_idx`.

#### 25. `watermark_events` *(Append-Only)*
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `student_id` | `uuid` | `NOT NULL` FK -> `users(id)` `ON DELETE RESTRICT` |
| `session_id` | `uuid` | `NOT NULL` FK -> `playback_sessions(id)` `ON DELETE CASCADE` |
| `event_type` | `watermark_event_type` | `NOT NULL` |
| `metadata` | `jsonb` | `NOT NULL DEFAULT '{}'` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

**Indexes:** `watermark_events_session_created_idx` (`(session_id, created_at DESC)`), `watermark_events_student_id_idx`.

---

### 3.6 Platform Configuration, Notifications & Append-Only Audit (5 Tables)

#### 26. `platform_settings`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `key` | `text` | `NOT NULL UNIQUE` |
| `value` | `jsonb` | `NOT NULL` |
| `description` | `text` | Nullable |
| `updated_by_id` | `uuid` | Nullable FK -> `users(id)` `ON DELETE SET NULL` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

**Indexes:** `platform_settings_updated_by_id_idx`.

#### 27. `security_policies`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `name` | `text` | `NOT NULL UNIQUE DEFAULT 'default'` |
| `device_security_mode` | `device_security_mode` | `NOT NULL DEFAULT 'HOLD_FOR_ADMIN_APPROVAL'` |
| `strict_auto_ban` | `boolean` | `NOT NULL DEFAULT false` (kept synced with `device_security_mode` via service + check constraint) |
| `device_limit` | `integer` | `NOT NULL DEFAULT 1 CHECK (device_limit >= 1)` |
| `default_offline_license_days` | `integer` | `NOT NULL DEFAULT 7 CHECK (default_offline_license_days BETWEEN 1 AND 30)` |
| `online_auth_ttl_seconds` | `integer` | `NOT NULL DEFAULT 300 CHECK (online_auth_ttl_seconds BETWEEN 60 AND 3600)` |
| `require_platform_attestation` | `boolean` | `NOT NULL DEFAULT true` |
| `block_playback_on_open_alert` | `boolean` | `NOT NULL DEFAULT true` |
| `mask_watermark_phone` | `boolean` | `NOT NULL DEFAULT true` |
| `updated_by_id` | `uuid` | Nullable FK -> `users(id)` `ON DELETE SET NULL` |
| `updated_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

**Check Constraint:** `(device_security_mode = 'STRICT_AUTO_BAN' AND strict_auto_ban = true) OR (device_security_mode = 'HOLD_FOR_ADMIN_APPROVAL' AND strict_auto_ban = false)`.

#### 28. `notifications`
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `user_id` | `uuid` | `NOT NULL` FK -> `users(id)` `ON DELETE CASCADE` |
| `type` | `notification_type` | `NOT NULL` |
| `title_ar` | `text` | `NOT NULL` |
| `title_en` | `text` | Nullable |
| `body_ar` | `text` | `NOT NULL` |
| `body_en` | `text` | Nullable |
| `payload` | `jsonb` | `NOT NULL DEFAULT '{}'` |
| `read_at` | `timestamptz` | Nullable |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

**Indexes:** `notifications_unread_user_idx` (`(user_id, created_at DESC) WHERE read_at IS NULL`), `notifications_user_created_idx` (`(user_id, created_at DESC, id DESC)`).

#### 29. `audit_logs` *(Append-Only)*
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `actor_id` | `uuid` | Nullable FK -> `users(id)` `ON DELETE SET NULL` (NULL for system/cron jobs) |
| `actor_roles` | `text[]` | `NOT NULL DEFAULT '{}'` |
| `action` | `text` | `NOT NULL` (e.g., `USER_APPROVED`, `DEVICE_RESET`, `ENROLLMENT_REVOKED`, `SECURITY_POLICY_UPDATED`) |
| `target_type` | `text` | `NOT NULL` (e.g., `USER`, `ENROLLMENT`, `DEVICE_BINDING`, `SECURITY_ALERT`, `COURSE`) |
| `target_id` | `uuid` | Nullable |
| `ip_address` | `text` | Nullable |
| `request_id` | `text` | Nullable |
| `metadata` | `jsonb` | `NOT NULL DEFAULT '{}'` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

**Indexes:** `audit_logs_created_id_idx` (`(created_at DESC, id DESC)` for cursor pagination), `audit_logs_actor_created_idx` (`(actor_id, created_at DESC)`), `audit_logs_target_idx` (`(target_type, target_id, created_at DESC)`), `audit_logs_action_created_idx` (`(action, created_at DESC)`).

#### 30. `admin_actions` *(Append-Only)*
| Column | Type | Constraints / Notes |
|---|---|---|
| `id` | `uuid` | PK |
| `alert_id` | `uuid` | `NOT NULL` FK -> `security_alerts(id)` `ON DELETE RESTRICT` |
| `admin_id` | `uuid` | `NOT NULL` FK -> `users(id)` `ON DELETE RESTRICT` |
| `action` | `admin_security_action` | `NOT NULL` |
| `reason` | `text` | `NOT NULL` |
| `before_state` | `jsonb` | `NOT NULL` |
| `after_state` | `jsonb` | `NOT NULL` |
| `created_at` | `timestamptz` | `NOT NULL DEFAULT now()` |

**Indexes:** `admin_actions_alert_created_idx` (`(alert_id, created_at DESC)`), `admin_actions_admin_created_idx` (`(admin_id, created_at DESC)`).

*(Note: Count = 30 tables listed explicitly above including `instructor_assistants` under §3.1 — 31 physical tables total when counting `instructors` and `instructor_assistants` separately.)*

---

## 4. Custom Migration SQL (Idempotent Constraints & Partial Indexes)

Because Prisma schema syntax does not yet express partial unique indexes or complex `CHECK` constraints natively, the initial migration appends idempotent SQL blocks following PostgreSQL best practices:

```sql
-- 1. Strict single active device per student
CREATE UNIQUE INDEX IF NOT EXISTS device_bindings_one_active_per_student_uidx
  ON device_bindings (student_id)
  WHERE status = 'ACTIVE';

-- 2. Soft-delete-safe unique phone and case-insensitive email
CREATE UNIQUE INDEX IF NOT EXISTS users_active_phone_uidx
  ON users (phone)
  WHERE deleted_at IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS users_active_email_uidx
  ON users (lower(email))
  WHERE email IS NOT NULL AND deleted_at IS NULL;

-- 3. At most one PENDING or ACTIVE enrollment per (student, course)
CREATE UNIQUE INDEX IF NOT EXISTS enrollments_active_or_pending_uidx
  ON enrollments (student_id, course_id)
  WHERE status IN ('PENDING', 'ACTIVE');

-- 4. Filtered hot-queue partial indexes
CREATE INDEX IF NOT EXISTS users_pending_idx
  ON users (created_at ASC)
  WHERE status = 'PENDING' AND deleted_at IS NULL;

CREATE INDEX IF NOT EXISTS security_alerts_open_created_idx
  ON security_alerts (created_at DESC, id DESC)
  WHERE status = 'OPEN';

CREATE INDEX IF NOT EXISTS notifications_unread_user_idx
  ON notifications (user_id, created_at DESC)
  WHERE read_at IS NULL;

CREATE INDEX IF NOT EXISTS offline_licenses_expiring_idx
  ON offline_licenses (expires_at ASC)
  WHERE status IN ('ISSUED', 'DOWNLOADED', 'ACTIVE');

CREATE INDEX IF NOT EXISTS playback_sessions_student_active_idx
  ON playback_sessions (student_id, started_at DESC)
  WHERE ended_at IS NULL;

-- 5. Idempotent domain CHECK constraints
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'security_alerts_risk_score_range_chk') THEN
    ALTER TABLE security_alerts
      ADD CONSTRAINT security_alerts_risk_score_range_chk CHECK (risk_score BETWEEN 0 AND 100);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'security_policies_mode_sync_chk') THEN
    ALTER TABLE security_policies
      ADD CONSTRAINT security_policies_mode_sync_chk CHECK (
        (device_security_mode = 'STRICT_AUTO_BAN' AND strict_auto_ban = true)
        OR (device_security_mode = 'HOLD_FOR_ADMIN_APPROVAL' AND strict_auto_ban = false)
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payment_records_amount_non_negative_chk') THEN
    ALTER TABLE payment_records
      ADD CONSTRAINT payment_records_amount_non_negative_chk CHECK (amount >= 0);
  END IF;
END $$;
```

---

## 5. Seed & Secure Bootstrap Plan

The idempotent seed script (`prisma/seed.ts`) performs:
1. **Roles**: Upserts `SUPER_ADMIN`, `ADMIN`, `INSTRUCTOR`, `ASSISTANT`, `STUDENT`.
2. **Default Security Policy**: Upserts `name = 'default'` with `device_security_mode = 'HOLD_FOR_ADMIN_APPROVAL'`, `strict_auto_ban = false`, `device_limit = 1`, `default_offline_license_days = 7`, `online_auth_ttl_seconds = 300`, `require_platform_attestation = true`, `block_playback_on_open_alert = true`, `mask_watermark_phone = true`.
3. **Default Platform Settings**: Upserts platform name (`ar`/`en`), default locale (`ar`), support contact metadata, and maintenance mode flag.
4. **Initial Subject**: Upserts `chemistry` (`الكيمياء` / `Chemistry`) as the launch subject without hardcoding it anywhere in business logic.
5. **Super Admin Bootstrap**: Reads `BOOTSTRAP_SUPER_ADMIN_EMAIL`, `BOOTSTRAP_SUPER_ADMIN_PHONE`, `BOOTSTRAP_SUPER_ADMIN_NAME`, and `BOOTSTRAP_SUPER_ADMIN_PASSWORD` from environment variables only (never hardcoded, never committed). If no `SUPER_ADMIN` user exists and env vars are provided, creates the user with Argon2id hash, `status = 'ACTIVE'`, and assigns the `SUPER_ADMIN` role.
