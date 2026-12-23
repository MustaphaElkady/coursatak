-- CreateEnum
CREATE TYPE "user_status" AS ENUM ('PENDING', 'ACTIVE', 'SUSPENDED', 'BANNED', 'REJECTED');

-- CreateEnum
CREATE TYPE "role_name" AS ENUM ('SUPER_ADMIN', 'ADMIN', 'INSTRUCTOR', 'ASSISTANT', 'STUDENT');

-- CreateEnum
CREATE TYPE "instructor_status" AS ENUM ('ACTIVE', 'INACTIVE', 'SUSPENDED');

-- CreateEnum
CREATE TYPE "course_status" AS ENUM ('DRAFT', 'PUBLISHED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "course_material_type" AS ENUM ('PDF_NOTES', 'WORKSHEET', 'SLIDES', 'SOLUTION_KEY', 'OTHER');

-- CreateEnum
CREATE TYPE "enrollment_status" AS ENUM ('PENDING', 'ACTIVE', 'EXPIRED', 'REVOKED', 'REJECTED');

-- CreateEnum
CREATE TYPE "approval_decision" AS ENUM ('APPROVED', 'REJECTED', 'REVOKED');

-- CreateEnum
CREATE TYPE "payment_verification_status" AS ENUM ('PENDING', 'VERIFIED', 'REJECTED', 'REFUNDED');

-- CreateEnum
CREATE TYPE "device_platform" AS ENUM ('ANDROID', 'IOS');

-- CreateEnum
CREATE TYPE "device_binding_status" AS ENUM ('ACTIVE', 'BLOCKED', 'REVOKED');

-- CreateEnum
CREATE TYPE "attestation_status" AS ENUM ('VERIFIED_STRONG', 'VERIFIED_BASIC', 'FAILED', 'UNVERIFIED', 'NOT_APPLICABLE');

-- CreateEnum
CREATE TYPE "security_alert_event_type" AS ENUM ('SECOND_DEVICE', 'REINSTALL', 'INTEGRITY_FAILURE', 'TOKEN_REUSE', 'DUPLICATE_SESSION');

-- CreateEnum
CREATE TYPE "security_alert_status" AS ENUM ('OPEN', 'APPROVED', 'BLOCKED', 'BANNED', 'DISMISSED');

-- CreateEnum
CREATE TYPE "admin_security_action" AS ENUM ('APPROVE_AND_RESET_DEVICE', 'KEEP_BLOCKED', 'PERMANENTLY_BAN');

-- CreateEnum
CREATE TYPE "device_security_mode" AS ENUM ('HOLD_FOR_ADMIN_APPROVAL', 'STRICT_AUTO_BAN');

-- CreateEnum
CREATE TYPE "video_provider" AS ENUM ('PLACEHOLDER', 'VDOCIPHER', 'BUNNY_STREAM', 'CUSTOM_DRM');

-- CreateEnum
CREATE TYPE "video_asset_status" AS ENUM ('UPLOADING', 'PROCESSING', 'READY', 'FAILED', 'ARCHIVED');

-- CreateEnum
CREATE TYPE "offline_license_status" AS ENUM ('REQUESTED', 'VALIDATING', 'ISSUED', 'DENIED', 'DOWNLOADED', 'ACTIVE', 'EXPIRED', 'REVOCATION_PENDING', 'REVOKED');

-- CreateEnum
CREATE TYPE "download_status" AS ENUM ('QUEUED', 'DOWNLOADING', 'COMPLETED', 'FAILED', 'DELETED', 'REVOKED');

-- CreateEnum
CREATE TYPE "watermark_event_type" AS ENUM ('RENDERED', 'REPOSITIONED', 'CAPTURE_DETECTED', 'TAMPER_DETECTED');

-- CreateEnum
CREATE TYPE "notification_type" AS ENUM ('ACCOUNT_APPROVED', 'ACCOUNT_REJECTED', 'ENROLLMENT_APPROVED', 'ENROLLMENT_REVOKED', 'ENROLLMENT_EXPIRING', 'SECURITY_ALERT', 'DEVICE_RESET', 'SYSTEM_ANNOUNCEMENT');

-- CreateTable
CREATE TABLE "users" (
    "id" UUID NOT NULL,
    "full_name" TEXT NOT NULL,
    "phone" TEXT NOT NULL,
    "email" TEXT,
    "password_hash" TEXT NOT NULL,
    "status" "user_status" NOT NULL DEFAULT 'PENDING',
    "status_reason" TEXT,
    "approved_by_id" UUID,
    "approved_at" TIMESTAMPTZ(6),
    "last_login_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "users_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "roles" (
    "id" UUID NOT NULL,
    "name" "role_name" NOT NULL,
    "description" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "user_roles" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "role_id" UUID NOT NULL,
    "assigned_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "user_roles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "refresh_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "device_binding_id" UUID,
    "family_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "replaced_by_id" UUID,
    "ip_address" TEXT,
    "user_agent" TEXT,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "revoke_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "refresh_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "password_reset_tokens" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "token_hash" TEXT NOT NULL,
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "used_at" TIMESTAMPTZ(6),
    "requested_ip" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "password_reset_tokens_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "student_profiles" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "student_code" TEXT NOT NULL,
    "university" TEXT NOT NULL,
    "faculty" TEXT,
    "academic_year" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "student_profiles_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "instructors" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "display_name_ar" TEXT NOT NULL,
    "display_name_en" TEXT,
    "bio_ar" TEXT,
    "bio_en" TEXT,
    "specialization_ar" TEXT NOT NULL,
    "specialization_en" TEXT,
    "avatar_storage_key" TEXT,
    "status" "instructor_status" NOT NULL DEFAULT 'ACTIVE',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "instructors_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "instructor_assistants" (
    "id" UUID NOT NULL,
    "instructor_id" UUID NOT NULL,
    "assistant_user_id" UUID NOT NULL,
    "permissions" JSONB NOT NULL DEFAULT '[]',
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "granted_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "instructor_assistants_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "subjects" (
    "id" UUID NOT NULL,
    "name_ar" TEXT NOT NULL,
    "name_en" TEXT,
    "slug" TEXT NOT NULL,
    "description_ar" TEXT,
    "description_en" TEXT,
    "is_active" BOOLEAN NOT NULL DEFAULT true,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "subjects_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "courses" (
    "id" UUID NOT NULL,
    "instructor_id" UUID NOT NULL,
    "subject_id" UUID NOT NULL,
    "title_ar" TEXT NOT NULL,
    "title_en" TEXT,
    "slug" TEXT NOT NULL,
    "description_ar" TEXT,
    "description_en" TEXT,
    "academic_level" TEXT,
    "price_amount" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "currency" TEXT NOT NULL DEFAULT 'EGP',
    "offline_license_days_override" INTEGER,
    "status" "course_status" NOT NULL DEFAULT 'DRAFT',
    "published_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "courses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "course_sections" (
    "id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "title_ar" TEXT NOT NULL,
    "title_en" TEXT,
    "position" INTEGER NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "course_sections_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lessons" (
    "id" UUID NOT NULL,
    "section_id" UUID NOT NULL,
    "title_ar" TEXT NOT NULL,
    "title_en" TEXT,
    "description_ar" TEXT,
    "description_en" TEXT,
    "video_asset_id" UUID,
    "duration_seconds" INTEGER NOT NULL DEFAULT 0,
    "position" INTEGER NOT NULL,
    "is_published" BOOLEAN NOT NULL DEFAULT false,
    "allow_offline_download" BOOLEAN NOT NULL DEFAULT true,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,
    "deleted_at" TIMESTAMPTZ(6),

    CONSTRAINT "lessons_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "course_materials" (
    "id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "lesson_id" UUID,
    "title_ar" TEXT NOT NULL,
    "title_en" TEXT,
    "file_key" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "file_size_bytes" BIGINT NOT NULL,
    "type" "course_material_type" NOT NULL DEFAULT 'PDF_NOTES',
    "allow_download" BOOLEAN NOT NULL DEFAULT true,
    "uploaded_by_id" UUID,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "course_materials_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "course_thumbnails" (
    "id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "storage_key" TEXT NOT NULL,
    "mime_type" TEXT NOT NULL,
    "width" INTEGER,
    "height" INTEGER,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "course_thumbnails_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "lesson_progress" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "lesson_id" UUID NOT NULL,
    "last_position_seconds" INTEGER NOT NULL DEFAULT 0,
    "completion_percentage" INTEGER NOT NULL DEFAULT 0,
    "completed_at" TIMESTAMPTZ(6),
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "lesson_progress_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "enrollments" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "course_id" UUID NOT NULL,
    "status" "enrollment_status" NOT NULL DEFAULT 'PENDING',
    "activated_at" TIMESTAMPTZ(6),
    "expires_at" TIMESTAMPTZ(6),
    "revoked_at" TIMESTAMPTZ(6),
    "revoke_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "enrollments_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "enrollment_approvals" (
    "id" UUID NOT NULL,
    "enrollment_id" UUID NOT NULL,
    "admin_id" UUID NOT NULL,
    "decision" "approval_decision" NOT NULL,
    "note" TEXT,
    "decided_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "enrollment_approvals_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "payment_records" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "course_id" UUID,
    "enrollment_id" UUID,
    "amount" DECIMAL(12,2) NOT NULL,
    "currency" TEXT NOT NULL DEFAULT 'EGP',
    "payment_method" TEXT NOT NULL,
    "reference" TEXT NOT NULL,
    "receipt_storage_key" TEXT,
    "verification_status" "payment_verification_status" NOT NULL DEFAULT 'PENDING',
    "verified_by_id" UUID,
    "verified_at" TIMESTAMPTZ(6),
    "verification_note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "payment_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "enrollment_history" (
    "id" UUID NOT NULL,
    "enrollment_id" UUID NOT NULL,
    "previous_status" "enrollment_status",
    "new_status" "enrollment_status" NOT NULL,
    "changed_by_id" UUID,
    "reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "enrollment_history_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "device_bindings" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "device_id_hash" TEXT NOT NULL,
    "app_instance_id" TEXT NOT NULL,
    "public_key" TEXT NOT NULL,
    "platform" "device_platform" NOT NULL,
    "device_manufacturer" TEXT,
    "device_model" TEXT NOT NULL,
    "os_version" TEXT NOT NULL,
    "attestation_status" "attestation_status" NOT NULL DEFAULT 'UNVERIFIED',
    "attestation_provider" TEXT,
    "attestation_metadata" JSONB,
    "status" "device_binding_status" NOT NULL DEFAULT 'ACTIVE',
    "first_bound_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_seen_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_ip_address" TEXT,
    "revoked_at" TIMESTAMPTZ(6),
    "revoked_by_id" UUID,
    "revoke_reason" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "device_bindings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "security_alerts" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "existing_binding_id" UUID,
    "attempted_app_instance_id" TEXT,
    "attempted_device_fingerprint" TEXT NOT NULL,
    "attempted_public_key" TEXT,
    "platform" "device_platform",
    "device_manufacturer" TEXT,
    "device_model" TEXT,
    "os_version" TEXT,
    "ip_address" TEXT NOT NULL,
    "country_code" TEXT,
    "attestation_status" "attestation_status" NOT NULL DEFAULT 'UNVERIFIED',
    "event_type" "security_alert_event_type" NOT NULL,
    "risk_score" INTEGER NOT NULL,
    "risk_signals" JSONB NOT NULL DEFAULT '{}',
    "status" "security_alert_status" NOT NULL DEFAULT 'OPEN',
    "admin_id" UUID,
    "resolution_note" TEXT,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolved_at" TIMESTAMPTZ(6),

    CONSTRAINT "security_alerts_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "video_assets" (
    "id" UUID NOT NULL,
    "instructor_id" UUID NOT NULL,
    "provider" "video_provider" NOT NULL DEFAULT 'PLACEHOLDER',
    "provider_asset_id" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "duration_seconds" INTEGER,
    "status" "video_asset_status" NOT NULL DEFAULT 'UPLOADING',
    "provider_metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "video_assets_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "offline_licenses" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "lesson_id" UUID NOT NULL,
    "device_binding_id" UUID NOT NULL,
    "video_asset_id" UUID NOT NULL,
    "provider" "video_provider" NOT NULL,
    "provider_license_id" TEXT,
    "status" "offline_license_status" NOT NULL DEFAULT 'REQUESTED',
    "watermark_payload" JSONB NOT NULL,
    "issued_at" TIMESTAMPTZ(6),
    "expires_at" TIMESTAMPTZ(6) NOT NULL,
    "revoked_at" TIMESTAMPTZ(6),
    "revoke_reason" TEXT,
    "last_synced_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "offline_licenses_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "playback_sessions" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "lesson_id" UUID NOT NULL,
    "device_binding_id" UUID NOT NULL,
    "is_offline" BOOLEAN NOT NULL DEFAULT false,
    "offline_license_id" UUID,
    "ip_address" TEXT,
    "watermark_session_tag" TEXT NOT NULL,
    "started_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "last_heartbeat_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "ended_at" TIMESTAMPTZ(6),
    "termination_reason" TEXT,

    CONSTRAINT "playback_sessions_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "download_records" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "lesson_id" UUID NOT NULL,
    "device_binding_id" UUID NOT NULL,
    "offline_license_id" UUID,
    "status" "download_status" NOT NULL DEFAULT 'QUEUED',
    "file_size_bytes" BIGINT,
    "downloaded_at" TIMESTAMPTZ(6),
    "deleted_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "download_records_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "watermark_events" (
    "id" UUID NOT NULL,
    "student_id" UUID NOT NULL,
    "session_id" UUID NOT NULL,
    "event_type" "watermark_event_type" NOT NULL,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "watermark_events_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "platform_settings" (
    "id" UUID NOT NULL,
    "key" TEXT NOT NULL,
    "value" JSONB NOT NULL,
    "description" TEXT,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "platform_settings_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "security_policies" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL DEFAULT 'default',
    "device_security_mode" "device_security_mode" NOT NULL DEFAULT 'HOLD_FOR_ADMIN_APPROVAL',
    "strict_auto_ban" BOOLEAN NOT NULL DEFAULT false,
    "device_limit" INTEGER NOT NULL DEFAULT 1,
    "default_offline_license_days" INTEGER NOT NULL DEFAULT 7,
    "online_auth_ttl_seconds" INTEGER NOT NULL DEFAULT 300,
    "require_platform_attestation" BOOLEAN NOT NULL DEFAULT true,
    "block_playback_on_open_alert" BOOLEAN NOT NULL DEFAULT true,
    "mask_watermark_phone" BOOLEAN NOT NULL DEFAULT true,
    "updated_by_id" UUID,
    "updated_at" TIMESTAMPTZ(6) NOT NULL,

    CONSTRAINT "security_policies_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "notifications" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "type" "notification_type" NOT NULL,
    "title_ar" TEXT NOT NULL,
    "title_en" TEXT,
    "body_ar" TEXT NOT NULL,
    "body_en" TEXT,
    "payload" JSONB NOT NULL DEFAULT '{}',
    "read_at" TIMESTAMPTZ(6),
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "notifications_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "audit_logs" (
    "id" UUID NOT NULL,
    "actor_id" UUID,
    "actor_roles" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "action" TEXT NOT NULL,
    "target_type" TEXT NOT NULL,
    "target_id" UUID,
    "ip_address" TEXT,
    "request_id" TEXT,
    "metadata" JSONB NOT NULL DEFAULT '{}',
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "audit_logs_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "admin_actions" (
    "id" UUID NOT NULL,
    "alert_id" UUID NOT NULL,
    "admin_id" UUID NOT NULL,
    "action" "admin_security_action" NOT NULL,
    "reason" TEXT NOT NULL,
    "before_state" JSONB NOT NULL,
    "after_state" JSONB NOT NULL,
    "created_at" TIMESTAMPTZ(6) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "admin_actions_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "users_status_created_idx" ON "users"("status", "created_at" DESC);

-- CreateIndex
CREATE INDEX "users_approved_by_id_idx" ON "users"("approved_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "roles_name_key" ON "roles"("name");

-- CreateIndex
CREATE INDEX "user_roles_user_id_idx" ON "user_roles"("user_id");

-- CreateIndex
CREATE INDEX "user_roles_role_id_idx" ON "user_roles"("role_id");

-- CreateIndex
CREATE INDEX "user_roles_assigned_by_id_idx" ON "user_roles"("assigned_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "user_roles_user_role_uidx" ON "user_roles"("user_id", "role_id");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_token_hash_key" ON "refresh_tokens"("token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "refresh_tokens_replaced_by_id_key" ON "refresh_tokens"("replaced_by_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_user_expires_idx" ON "refresh_tokens"("user_id", "expires_at" DESC);

-- CreateIndex
CREATE INDEX "refresh_tokens_family_id_idx" ON "refresh_tokens"("family_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_device_binding_id_idx" ON "refresh_tokens"("device_binding_id");

-- CreateIndex
CREATE INDEX "refresh_tokens_expires_at_idx" ON "refresh_tokens"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "password_reset_tokens_token_hash_key" ON "password_reset_tokens"("token_hash");

-- CreateIndex
CREATE INDEX "password_reset_tokens_user_id_idx" ON "password_reset_tokens"("user_id");

-- CreateIndex
CREATE INDEX "password_reset_tokens_expires_at_idx" ON "password_reset_tokens"("expires_at");

-- CreateIndex
CREATE UNIQUE INDEX "student_profiles_user_id_key" ON "student_profiles"("user_id");

-- CreateIndex
CREATE UNIQUE INDEX "student_profiles_student_code_key" ON "student_profiles"("student_code");

-- CreateIndex
CREATE INDEX "student_profiles_university_idx" ON "student_profiles"("university");

-- CreateIndex
CREATE UNIQUE INDEX "instructors_user_id_key" ON "instructors"("user_id");

-- CreateIndex
CREATE INDEX "instructors_status_idx" ON "instructors"("status");

-- CreateIndex
CREATE INDEX "instructor_assistants_instructor_id_idx" ON "instructor_assistants"("instructor_id");

-- CreateIndex
CREATE INDEX "instructor_assistants_assistant_user_id_idx" ON "instructor_assistants"("assistant_user_id");

-- CreateIndex
CREATE INDEX "instructor_assistants_granted_by_id_idx" ON "instructor_assistants"("granted_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "instructor_assistants_pair_uidx" ON "instructor_assistants"("instructor_id", "assistant_user_id");

-- CreateIndex
CREATE UNIQUE INDEX "subjects_slug_key" ON "subjects"("slug");

-- CreateIndex
CREATE INDEX "subjects_active_sort_idx" ON "subjects"("is_active", "sort_order");

-- CreateIndex
CREATE UNIQUE INDEX "courses_slug_key" ON "courses"("slug");

-- CreateIndex
CREATE INDEX "courses_instructor_status_idx" ON "courses"("instructor_id", "status");

-- CreateIndex
CREATE INDEX "courses_subject_status_idx" ON "courses"("subject_id", "status");

-- CreateIndex
CREATE INDEX "course_sections_course_position_idx" ON "course_sections"("course_id", "position");

-- CreateIndex
CREATE INDEX "lessons_section_position_idx" ON "lessons"("section_id", "position");

-- CreateIndex
CREATE INDEX "lessons_video_asset_id_idx" ON "lessons"("video_asset_id");

-- CreateIndex
CREATE INDEX "course_materials_course_id_idx" ON "course_materials"("course_id");

-- CreateIndex
CREATE INDEX "course_materials_lesson_id_idx" ON "course_materials"("lesson_id");

-- CreateIndex
CREATE INDEX "course_materials_uploaded_by_id_idx" ON "course_materials"("uploaded_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "course_thumbnails_course_id_key" ON "course_thumbnails"("course_id");

-- CreateIndex
CREATE INDEX "lesson_progress_student_id_idx" ON "lesson_progress"("student_id");

-- CreateIndex
CREATE INDEX "lesson_progress_lesson_id_idx" ON "lesson_progress"("lesson_id");

-- CreateIndex
CREATE UNIQUE INDEX "lesson_progress_student_lesson_uidx" ON "lesson_progress"("student_id", "lesson_id");

-- CreateIndex
CREATE INDEX "enrollments_student_status_expires_idx" ON "enrollments"("student_id", "status", "expires_at");

-- CreateIndex
CREATE INDEX "enrollments_course_status_idx" ON "enrollments"("course_id", "status");

-- CreateIndex
CREATE INDEX "enrollment_approvals_enrollment_id_idx" ON "enrollment_approvals"("enrollment_id");

-- CreateIndex
CREATE INDEX "enrollment_approvals_admin_id_idx" ON "enrollment_approvals"("admin_id");

-- CreateIndex
CREATE INDEX "payment_records_student_id_idx" ON "payment_records"("student_id");

-- CreateIndex
CREATE INDEX "payment_records_course_id_idx" ON "payment_records"("course_id");

-- CreateIndex
CREATE INDEX "payment_records_enrollment_id_idx" ON "payment_records"("enrollment_id");

-- CreateIndex
CREATE INDEX "payment_records_verified_by_id_idx" ON "payment_records"("verified_by_id");

-- CreateIndex
CREATE INDEX "payment_records_reference_idx" ON "payment_records"("reference");

-- CreateIndex
CREATE INDEX "enrollment_history_enrollment_created_idx" ON "enrollment_history"("enrollment_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "enrollment_history_changed_by_id_idx" ON "enrollment_history"("changed_by_id");

-- CreateIndex
CREATE INDEX "device_bindings_student_instance_status_idx" ON "device_bindings"("student_id", "app_instance_id", "status");

-- CreateIndex
CREATE INDEX "device_bindings_device_id_hash_idx" ON "device_bindings"("device_id_hash");

-- CreateIndex
CREATE INDEX "device_bindings_revoked_by_id_idx" ON "device_bindings"("revoked_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "device_bindings_student_instance_uidx" ON "device_bindings"("student_id", "app_instance_id");

-- CreateIndex
CREATE INDEX "security_alerts_student_created_idx" ON "security_alerts"("student_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "security_alerts_status_created_idx" ON "security_alerts"("status", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "security_alerts_existing_binding_id_idx" ON "security_alerts"("existing_binding_id");

-- CreateIndex
CREATE INDEX "security_alerts_admin_id_idx" ON "security_alerts"("admin_id");

-- CreateIndex
CREATE INDEX "video_assets_instructor_id_idx" ON "video_assets"("instructor_id");

-- CreateIndex
CREATE INDEX "video_assets_status_idx" ON "video_assets"("status");

-- CreateIndex
CREATE UNIQUE INDEX "video_assets_provider_asset_uidx" ON "video_assets"("provider", "provider_asset_id");

-- CreateIndex
CREATE INDEX "offline_licenses_student_device_status_idx" ON "offline_licenses"("student_id", "device_binding_id", "status");

-- CreateIndex
CREATE INDEX "offline_licenses_lesson_id_idx" ON "offline_licenses"("lesson_id");

-- CreateIndex
CREATE INDEX "offline_licenses_device_binding_id_idx" ON "offline_licenses"("device_binding_id");

-- CreateIndex
CREATE INDEX "offline_licenses_video_asset_id_idx" ON "offline_licenses"("video_asset_id");

-- CreateIndex
CREATE INDEX "playback_sessions_student_started_idx" ON "playback_sessions"("student_id", "started_at" DESC);

-- CreateIndex
CREATE INDEX "playback_sessions_lesson_id_idx" ON "playback_sessions"("lesson_id");

-- CreateIndex
CREATE INDEX "playback_sessions_device_binding_id_idx" ON "playback_sessions"("device_binding_id");

-- CreateIndex
CREATE INDEX "playback_sessions_offline_license_id_idx" ON "playback_sessions"("offline_license_id");

-- CreateIndex
CREATE INDEX "download_records_student_device_status_idx" ON "download_records"("student_id", "device_binding_id", "status");

-- CreateIndex
CREATE INDEX "download_records_lesson_id_idx" ON "download_records"("lesson_id");

-- CreateIndex
CREATE INDEX "download_records_device_binding_id_idx" ON "download_records"("device_binding_id");

-- CreateIndex
CREATE INDEX "download_records_offline_license_id_idx" ON "download_records"("offline_license_id");

-- CreateIndex
CREATE INDEX "watermark_events_session_created_idx" ON "watermark_events"("session_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "watermark_events_student_id_idx" ON "watermark_events"("student_id");

-- CreateIndex
CREATE UNIQUE INDEX "platform_settings_key_key" ON "platform_settings"("key");

-- CreateIndex
CREATE INDEX "platform_settings_updated_by_id_idx" ON "platform_settings"("updated_by_id");

-- CreateIndex
CREATE UNIQUE INDEX "security_policies_name_key" ON "security_policies"("name");

-- CreateIndex
CREATE INDEX "security_policies_updated_by_id_idx" ON "security_policies"("updated_by_id");

-- CreateIndex
CREATE INDEX "notifications_user_created_idx" ON "notifications"("user_id", "created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_created_id_idx" ON "audit_logs"("created_at" DESC, "id" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_actor_created_idx" ON "audit_logs"("actor_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_target_created_idx" ON "audit_logs"("target_type", "target_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "audit_logs_action_created_idx" ON "audit_logs"("action", "created_at" DESC);

-- CreateIndex
CREATE INDEX "admin_actions_alert_created_idx" ON "admin_actions"("alert_id", "created_at" DESC);

-- CreateIndex
CREATE INDEX "admin_actions_admin_created_idx" ON "admin_actions"("admin_id", "created_at" DESC);

-- AddForeignKey
ALTER TABLE "users" ADD CONSTRAINT "users_approved_by_id_fkey" FOREIGN KEY ("approved_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_role_id_fkey" FOREIGN KEY ("role_id") REFERENCES "roles"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "user_roles" ADD CONSTRAINT "user_roles_assigned_by_id_fkey" FOREIGN KEY ("assigned_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_device_binding_id_fkey" FOREIGN KEY ("device_binding_id") REFERENCES "device_bindings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "refresh_tokens" ADD CONSTRAINT "refresh_tokens_replaced_by_id_fkey" FOREIGN KEY ("replaced_by_id") REFERENCES "refresh_tokens"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "password_reset_tokens" ADD CONSTRAINT "password_reset_tokens_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "student_profiles" ADD CONSTRAINT "student_profiles_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructors" ADD CONSTRAINT "instructors_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_assistants" ADD CONSTRAINT "instructor_assistants_instructor_id_fkey" FOREIGN KEY ("instructor_id") REFERENCES "instructors"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_assistants" ADD CONSTRAINT "instructor_assistants_assistant_user_id_fkey" FOREIGN KEY ("assistant_user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "instructor_assistants" ADD CONSTRAINT "instructor_assistants_granted_by_id_fkey" FOREIGN KEY ("granted_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "courses" ADD CONSTRAINT "courses_instructor_id_fkey" FOREIGN KEY ("instructor_id") REFERENCES "instructors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "courses" ADD CONSTRAINT "courses_subject_id_fkey" FOREIGN KEY ("subject_id") REFERENCES "subjects"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_sections" ADD CONSTRAINT "course_sections_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_section_id_fkey" FOREIGN KEY ("section_id") REFERENCES "course_sections"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lessons" ADD CONSTRAINT "lessons_video_asset_id_fkey" FOREIGN KEY ("video_asset_id") REFERENCES "video_assets"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_materials" ADD CONSTRAINT "course_materials_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_materials" ADD CONSTRAINT "course_materials_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_materials" ADD CONSTRAINT "course_materials_uploaded_by_id_fkey" FOREIGN KEY ("uploaded_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "course_thumbnails" ADD CONSTRAINT "course_thumbnails_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_progress" ADD CONSTRAINT "lesson_progress_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "lesson_progress" ADD CONSTRAINT "lesson_progress_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollments" ADD CONSTRAINT "enrollments_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollment_approvals" ADD CONSTRAINT "enrollment_approvals_enrollment_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollment_approvals" ADD CONSTRAINT "enrollment_approvals_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_records" ADD CONSTRAINT "payment_records_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_records" ADD CONSTRAINT "payment_records_course_id_fkey" FOREIGN KEY ("course_id") REFERENCES "courses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_records" ADD CONSTRAINT "payment_records_enrollment_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "payment_records" ADD CONSTRAINT "payment_records_verified_by_id_fkey" FOREIGN KEY ("verified_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollment_history" ADD CONSTRAINT "enrollment_history_enrollment_id_fkey" FOREIGN KEY ("enrollment_id") REFERENCES "enrollments"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "enrollment_history" ADD CONSTRAINT "enrollment_history_changed_by_id_fkey" FOREIGN KEY ("changed_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_bindings" ADD CONSTRAINT "device_bindings_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "device_bindings" ADD CONSTRAINT "device_bindings_revoked_by_id_fkey" FOREIGN KEY ("revoked_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_alerts" ADD CONSTRAINT "security_alerts_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_alerts" ADD CONSTRAINT "security_alerts_existing_binding_id_fkey" FOREIGN KEY ("existing_binding_id") REFERENCES "device_bindings"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_alerts" ADD CONSTRAINT "security_alerts_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "video_assets" ADD CONSTRAINT "video_assets_instructor_id_fkey" FOREIGN KEY ("instructor_id") REFERENCES "instructors"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offline_licenses" ADD CONSTRAINT "offline_licenses_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offline_licenses" ADD CONSTRAINT "offline_licenses_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offline_licenses" ADD CONSTRAINT "offline_licenses_device_binding_id_fkey" FOREIGN KEY ("device_binding_id") REFERENCES "device_bindings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "offline_licenses" ADD CONSTRAINT "offline_licenses_video_asset_id_fkey" FOREIGN KEY ("video_asset_id") REFERENCES "video_assets"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "playback_sessions" ADD CONSTRAINT "playback_sessions_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "playback_sessions" ADD CONSTRAINT "playback_sessions_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "playback_sessions" ADD CONSTRAINT "playback_sessions_device_binding_id_fkey" FOREIGN KEY ("device_binding_id") REFERENCES "device_bindings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "playback_sessions" ADD CONSTRAINT "playback_sessions_offline_license_id_fkey" FOREIGN KEY ("offline_license_id") REFERENCES "offline_licenses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "download_records" ADD CONSTRAINT "download_records_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "download_records" ADD CONSTRAINT "download_records_lesson_id_fkey" FOREIGN KEY ("lesson_id") REFERENCES "lessons"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "download_records" ADD CONSTRAINT "download_records_device_binding_id_fkey" FOREIGN KEY ("device_binding_id") REFERENCES "device_bindings"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "download_records" ADD CONSTRAINT "download_records_offline_license_id_fkey" FOREIGN KEY ("offline_license_id") REFERENCES "offline_licenses"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "watermark_events" ADD CONSTRAINT "watermark_events_student_id_fkey" FOREIGN KEY ("student_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "watermark_events" ADD CONSTRAINT "watermark_events_session_id_fkey" FOREIGN KEY ("session_id") REFERENCES "playback_sessions"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "platform_settings" ADD CONSTRAINT "platform_settings_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "security_policies" ADD CONSTRAINT "security_policies_updated_by_id_fkey" FOREIGN KEY ("updated_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "audit_logs" ADD CONSTRAINT "audit_logs_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_actions" ADD CONSTRAINT "admin_actions_alert_id_fkey" FOREIGN KEY ("alert_id") REFERENCES "security_alerts"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "admin_actions" ADD CONSTRAINT "admin_actions_admin_id_fkey" FOREIGN KEY ("admin_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE;

-- ============================================================================
-- Custom PostgreSQL Security Invariants, Partial Indexes & CHECK Constraints
-- ============================================================================

-- 1. Strict single active device binding per student (database-level race protection)
CREATE UNIQUE INDEX IF NOT EXISTS "device_bindings_one_active_per_student_uidx"
  ON "device_bindings" ("student_id")
  WHERE "status" = 'ACTIVE';

-- 2. Soft-delete-safe uniqueness for active user phone and case-insensitive email
CREATE UNIQUE INDEX IF NOT EXISTS "users_active_phone_uidx"
  ON "users" ("phone")
  WHERE "deleted_at" IS NULL;

CREATE UNIQUE INDEX IF NOT EXISTS "users_active_email_uidx"
  ON "users" (lower("email"))
  WHERE "email" IS NOT NULL AND "deleted_at" IS NULL;

-- 3. At most one PENDING or ACTIVE enrollment per (student, course) while preserving history
CREATE UNIQUE INDEX IF NOT EXISTS "enrollments_active_or_pending_uidx"
  ON "enrollments" ("student_id", "course_id")
  WHERE "status" IN ('PENDING', 'ACTIVE');

-- 4. Filtered hot-queue partial indexes
CREATE INDEX IF NOT EXISTS "users_pending_idx"
  ON "users" ("created_at" ASC)
  WHERE "status" = 'PENDING' AND "deleted_at" IS NULL;

CREATE INDEX IF NOT EXISTS "security_alerts_open_created_idx"
  ON "security_alerts" ("created_at" DESC, "id" DESC)
  WHERE "status" = 'OPEN';

CREATE INDEX IF NOT EXISTS "notifications_unread_user_idx"
  ON "notifications" ("user_id", "created_at" DESC)
  WHERE "read_at" IS NULL;

CREATE INDEX IF NOT EXISTS "offline_licenses_expiring_idx"
  ON "offline_licenses" ("expires_at" ASC)
  WHERE "status" IN ('ISSUED', 'DOWNLOADED', 'ACTIVE');

CREATE INDEX IF NOT EXISTS "playback_sessions_student_active_idx"
  ON "playback_sessions" ("student_id", "started_at" DESC)
  WHERE "ended_at" IS NULL;

CREATE INDEX IF NOT EXISTS "payment_records_pending_idx"
  ON "payment_records" ("created_at" ASC)
  WHERE "verification_status" = 'PENDING';

CREATE INDEX IF NOT EXISTS "courses_published_idx"
  ON "courses" ("created_at" DESC)
  WHERE "status" = 'PUBLISHED' AND "deleted_at" IS NULL;

-- 5. Idempotent domain CHECK constraints
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'security_alerts_risk_score_range_chk') THEN
    ALTER TABLE "security_alerts"
      ADD CONSTRAINT "security_alerts_risk_score_range_chk" CHECK ("risk_score" BETWEEN 0 AND 100);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'security_policies_mode_sync_chk') THEN
    ALTER TABLE "security_policies"
      ADD CONSTRAINT "security_policies_mode_sync_chk" CHECK (
        ("device_security_mode" = 'STRICT_AUTO_BAN' AND "strict_auto_ban" = true)
        OR ("device_security_mode" = 'HOLD_FOR_ADMIN_APPROVAL' AND "strict_auto_ban" = false)
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'security_policies_bounds_chk') THEN
    ALTER TABLE "security_policies"
      ADD CONSTRAINT "security_policies_bounds_chk" CHECK (
        "device_limit" >= 1
        AND "default_offline_license_days" BETWEEN 1 AND 30
        AND "online_auth_ttl_seconds" BETWEEN 60 AND 3600
      );
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'payment_records_amount_non_negative_chk') THEN
    ALTER TABLE "payment_records"
      ADD CONSTRAINT "payment_records_amount_non_negative_chk" CHECK ("amount" >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'courses_price_non_negative_chk') THEN
    ALTER TABLE "courses"
      ADD CONSTRAINT "courses_price_non_negative_chk" CHECK ("price_amount" >= 0);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'lesson_progress_bounds_chk') THEN
    ALTER TABLE "lesson_progress"
      ADD CONSTRAINT "lesson_progress_bounds_chk" CHECK (
        "last_position_seconds" >= 0 AND "completion_percentage" BETWEEN 0 AND 100
      );
  END IF;
END $$;
