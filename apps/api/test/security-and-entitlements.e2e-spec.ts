import { INestApplication, ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import {
  CourseStatus,
  DevicePlatform,
  DeviceSecurityMode,
  OfflineLicenseStatus,
  SecurityAlertEventType,
  SecurityAlertStatus,
  UserStatus,
} from '@prisma/client';
import { generateKeyPairSync, sign } from 'node:crypto';
import request from 'supertest';
import { API_HEADERS, ApiErrorCode } from '@coursatak/api-contracts';
import { AssistantPermission } from '@coursatak/shared-types';
import { AppModule } from '../src/app.module';
import { PrismaService } from '../src/database/prisma.service';

interface TestDeviceIdentity {
  appInstanceId: string;
  publicKeyPem: string;
  privateKey: ReturnType<typeof generateKeyPairSync>['privateKey'];
  platform: DevicePlatform;
  deviceManufacturer: string;
  deviceModel: string;
  osVersion: string;
  vendorSignal: string;
  attestationToken: string;
}

function createTestDevice(overrides: Partial<Omit<TestDeviceIdentity, 'publicKeyPem' | 'privateKey'>> = {}): TestDeviceIdentity {
  const { publicKey, privateKey } = generateKeyPairSync('ed25519');
  const publicKeyPem = publicKey.export({ type: 'spki', format: 'pem' }).toString();
  const suffix = `${Date.now()}-${Math.floor(Math.random() * 100000)}`;
  return {
    appInstanceId: overrides.appInstanceId ?? `inst-${suffix}`,
    publicKeyPem,
    privateKey,
    platform: overrides.platform ?? DevicePlatform.ANDROID,
    deviceManufacturer: overrides.deviceManufacturer ?? 'Samsung',
    deviceModel: overrides.deviceModel ?? 'SM-S928B',
    osVersion: overrides.osVersion ?? '14',
    vendorSignal: overrides.vendorSignal ?? `vendor-${suffix}`,
    attestationToken: overrides.attestationToken ?? 'mock_strong_play_integrity_token',
  };
}

describe('Phase 1 Backend — Security, RBAC, Device Binding & Entitlements (E2E)', () => {
  let app: INestApplication;
  let prisma: PrismaService;
  const runId = String(Date.now()).slice(-7);

  // Admin credentials seeded from .env.example
  const superAdminPhone = process.env.BOOTSTRAP_SUPER_ADMIN_PHONE || '+201000000001';
  const superAdminPassword = process.env.BOOTSTRAP_SUPER_ADMIN_PASSWORD || 'ChangeMe!SuperAdmin2026';

  let adminAccessToken: string;
  let adminRefreshToken: string;

  let chemistrySubjectId: string;
  let instructorAToken: string;
  let instructorAId: string;
  let instructorBToken: string;
  let assistantToken: string;
  let assistantUserId: string;

  let courseAId: string;
  let sectionAId: string;
  let lessonAId: string;
  let videoAssetAId: string;
  let courseBId: string;
  let lessonBId: string;

  const student1Phone = `+20111${runId}`;
  const student1Password = 'ChemStudent!2026';
  let student1Id: string;
  let student1Device1: TestDeviceIdentity;
  let student1Device1Token: string;
  let student1EnrollmentAId: string;

  let secondDeviceAlertId: string;
  let reinstallAlertId: string;
  let student1Device2: TestDeviceIdentity;
  let student1Device2Token: string;
  let activeOfflineLicenseId: string;

  async function loginStudentWithDevice(
    phone: string,
    password: string,
    device: TestDeviceIdentity,
  ) {
    const challengeRes = await request(app.getHttpServer())
      .post('/api/v1/auth/challenge')
      .expect(200);
    const { challengeId, nonce } = challengeRes.body.data;
    const canonical = `${challengeId}:${nonce}:${device.appInstanceId}:${phone}`;
    const signature = sign(null, Buffer.from(canonical, 'utf8'), device.privateKey).toString('base64');

    return request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({
        identifier: phone,
        password,
        deviceContext: {
          appInstanceId: device.appInstanceId,
          publicKey: device.publicKeyPem,
          platform: device.platform,
          deviceManufacturer: device.deviceManufacturer,
          deviceModel: device.deviceModel,
          osVersion: device.osVersion,
          vendorSignal: device.vendorSignal,
          attestationToken: device.attestationToken,
          challengeId,
          signature,
        },
      });
  }

  beforeAll(async () => {
    // Allow generous rate limits inside automated e2e runs
    process.env.THROTTLE_DEFAULT_LIMIT = '10000';
    process.env.NODE_ENV = 'test';

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    app.setGlobalPrefix('api/v1');
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        forbidNonWhitelisted: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.init();
    prisma = app.get(PrismaService);
  });

  afterAll(async () => {
    // Restore default HOLD_FOR_ADMIN_APPROVAL policy
    if (prisma) {
      await prisma.securityPolicy.updateMany({
        where: { name: 'default' },
        data: {
          deviceSecurityMode: DeviceSecurityMode.HOLD_FOR_ADMIN_APPROVAL,
          strictAutoBan: false,
        },
      });
    }
    if (app) {
      await app.close();
    }
  });

  // 1. Health probes
  it('1. verifies health probes and standard API envelope', async () => {
    const res = await request(app.getHttpServer()).get('/api/v1/health/ready').expect(200);
    expect(res.body.success).toBe(true);
    expect(res.body.data.status).toBe('ready');
    expect(res.body.meta.requestId).toBeDefined();
  });

  // 2. Super Admin login + refresh token rotation + reuse detection
  it('2. authenticates Super Admin, rotates refresh tokens, and detects refresh token reuse', async () => {
    const loginRes = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: superAdminPhone, password: superAdminPassword })
      .expect(200);

    adminAccessToken = loginRes.body.data.accessToken;
    adminRefreshToken = loginRes.body.data.refreshToken;
    expect(adminAccessToken).toBeDefined();
    expect(adminRefreshToken).toBeDefined();

    // Rotate refresh token once -> succeeds
    const rotatedRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: adminRefreshToken })
      .expect(200);

    const newRefreshToken = rotatedRes.body.data.refreshToken;
    expect(newRefreshToken).not.toBe(adminRefreshToken);

    // Reusing the already-rotated refresh token -> 401 AUTH_REFRESH_REUSE_DETECTED & revokes family!
    const reuseRes = await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: adminRefreshToken })
      .expect(401);
    expect(reuseRes.body.error.code).toBe(ApiErrorCode.AUTH_REFRESH_REUSE_DETECTED);

    // The replacement token in the compromised family is now also revoked!
    await request(app.getHttpServer())
      .post('/api/v1/auth/refresh')
      .send({ refreshToken: newRefreshToken })
      .expect(401);

    // Re-login cleanly for subsequent admin actions
    const freshLogin = await request(app.getHttpServer())
      .post('/api/v1/auth/login')
      .send({ identifier: superAdminPhone, password: superAdminPassword })
      .expect(200);
    adminAccessToken = freshLogin.body.data.accessToken;
  });

  // 3. Student registration & PENDING account restrictions
  it('3. registers student as PENDING, prevents duplicate phone, and blocks unapproved login', async () => {
    const regRes = await request(app.getHttpServer())
      .post('/api/v1/auth/students/register')
      .send({
        fullName: 'أحمد طارق الكيميائي',
        phone: student1Phone,
        email: `student1.${runId}@coursatak.local`,
        password: student1Password,
        university: 'جامعة القاهرة',
        faculty: 'كلية العلوم',
        academicYear: 'الفرقة الثانية',
      })
      .expect(201);

    student1Id = regRes.body.data.user.id;
    expect(regRes.body.data.user.status).toBe(UserStatus.PENDING);
    expect(regRes.body.data.user.studentProfile.studentCode).toMatch(/^STU-/);
    expect(regRes.body.data.approvalRequired).toBe(true);

    // Duplicate phone rejected
    const dupRes = await request(app.getHttpServer())
      .post('/api/v1/auth/students/register')
      .send({
        fullName: 'Duplicate Student',
        phone: student1Phone,
        password: student1Password,
        university: 'Cairo University',
        academicYear: 'Year 1',
      })
      .expect(409);
    expect(dupRes.body.error.code).toBe(ApiErrorCode.CONFLICT_DUPLICATE_PHONE);

    // Pending student cannot log in before admin approval
    student1Device1 = createTestDevice({
      deviceModel: 'SM-S928B',
      vendorSignal: `stable-vendor-${runId}`,
    });
    const pendingLoginRes = await loginStudentWithDevice(
      student1Phone,
      student1Password,
      student1Device1,
    );
    expect(pendingLoginRes.status).toBe(403);
    expect(pendingLoginRes.body.error.code).toBe(ApiErrorCode.AUTH_ACCOUNT_PENDING);
  });

  // 4. Multi-instructor creation, RBAC, resource ownership isolation & assistant delegation
  it('4. enforces RBAC, cross-instructor ownership isolation, and delegated assistant scopes', async () => {
    const subjectsRes = await request(app.getHttpServer())
      .get('/api/v1/subjects')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .expect(200);
    const chem = subjectsRes.body.data.find((s: { slug: string }) => s.slug === 'chemistry');
    expect(chem).toBeDefined();
    chemistrySubjectId = chem.id;

    // Provision Instructor A and Instructor B
    const instAPhone = `+20120${runId}`;
    const instBPhone = `+20121${runId}`;
    const instPass = 'Instructor!2026';

    const instARes = await request(app.getHttpServer())
      .post('/api/v1/instructors')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({
        fullName: 'د. كريم محمود',
        phone: instAPhone,
        password: instPass,
        displayNameAr: 'د. كريم محمود',
        specializationAr: 'الكيمياء العضوية',
      })
      .expect(201);
    instructorAId = instARes.body.data.id;

    await request(app.getHttpServer())
      .post('/api/v1/instructors')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({
        fullName: 'د. سارة حسن',
        phone: instBPhone,
        password: instPass,
        displayNameAr: 'د. سارة حسن',
        specializationAr: 'الكيمياء التحليلية',
      })
      .expect(201);

    instructorAToken = (
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ identifier: instAPhone, password: instPass })
        .expect(200)
    ).body.data.accessToken;

    instructorBToken = (
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ identifier: instBPhone, password: instPass })
        .expect(200)
    ).body.data.accessToken;

    // Instructor A cannot access admin security routes (RBAC check)
    const rbacRes = await request(app.getHttpServer())
      .get('/api/v1/security-alerts')
      .set('Authorization', `Bearer ${instructorAToken}`)
      .expect(403);
    expect(rbacRes.body.error.code).toBe(ApiErrorCode.AUTH_FORBIDDEN_ROLE);

    // Instructor A creates Course A, Section A, Video Asset A, Lesson A
    const courseARes = await request(app.getHttpServer())
      .post('/api/v1/courses')
      .set('Authorization', `Bearer ${instructorAToken}`)
      .send({
        subjectId: chemistrySubjectId,
        titleAr: 'الكيمياء العضوية ١',
        titleEn: 'Organic Chemistry I',
        slug: `organic-chem-1-${runId}`,
        priceAmount: '450.00',
      })
      .expect(201);
    courseAId = courseARes.body.data.id;

    await request(app.getHttpServer())
      .patch(`/api/v1/courses/${courseAId}/publish`)
      .set('Authorization', `Bearer ${instructorAToken}`)
      .expect(200);

    const sectionARes = await request(app.getHttpServer())
      .post(`/api/v1/courses/${courseAId}/sections`)
      .set('Authorization', `Bearer ${instructorAToken}`)
      .send({ titleAr: 'الباب الأول: الهيدروكربونات' })
      .expect(201);
    sectionAId = sectionARes.body.data.id;

    const uploadAuthRes = await request(app.getHttpServer())
      .post('/api/v1/video/assets/upload-authorization')
      .set('Authorization', `Bearer ${instructorAToken}`)
      .send({ title: 'Lecture 01 - Alkanes' })
      .expect(201);
    videoAssetAId = uploadAuthRes.body.data.asset.id;

    await request(app.getHttpServer())
      .post(`/api/v1/video/assets/${videoAssetAId}/complete-upload`)
      .set('Authorization', `Bearer ${instructorAToken}`)
      .expect(201);

    const lessonARes = await request(app.getHttpServer())
      .post(`/api/v1/sections/${sectionAId}/lessons`)
      .set('Authorization', `Bearer ${instructorAToken}`)
      .send({
        titleAr: 'المحاضرة الأولى: الألكانات',
        videoAssetId: videoAssetAId,
        durationSeconds: 1800,
        isPublished: true,
        allowOfflineDownload: true,
      })
      .expect(201);
    lessonAId = lessonARes.body.data.id;

    // Instructor B creates Course B + Lesson B (for enrollment isolation tests later)
    const courseBRes = await request(app.getHttpServer())
      .post('/api/v1/courses')
      .set('Authorization', `Bearer ${instructorBToken}`)
      .send({
        subjectId: chemistrySubjectId,
        titleAr: 'الكيمياء التحليلية ١',
        slug: `analytical-chem-1-${runId}`,
        priceAmount: '500.00',
      })
      .expect(201);
    courseBId = courseBRes.body.data.id;
    await request(app.getHttpServer())
      .patch(`/api/v1/courses/${courseBId}/publish`)
      .set('Authorization', `Bearer ${instructorBToken}`)
      .expect(200);
    const secB = (
      await request(app.getHttpServer())
        .post(`/api/v1/courses/${courseBId}/sections`)
        .set('Authorization', `Bearer ${instructorBToken}`)
        .send({ titleAr: 'المعايرة' })
        .expect(201)
    ).body.data;
    lessonBId = (
      await request(app.getHttpServer())
        .post(`/api/v1/sections/${secB.id}/lessons`)
        .set('Authorization', `Bearer ${instructorBToken}`)
        .send({ titleAr: 'محاضرة المعايرة', isPublished: true })
        .expect(201)
    ).body.data.id;

    // Ownership isolation: Instructor B MUST NOT modify Instructor A's course or add sections
    const forbiddenEdit = await request(app.getHttpServer())
      .patch(`/api/v1/courses/${courseAId}`)
      .set('Authorization', `Bearer ${instructorBToken}`)
      .send({ titleAr: 'محاولة تعديل غير مصرح بها' })
      .expect(403);
    expect(forbiddenEdit.body.error.code).toBe(ApiErrorCode.AUTH_FORBIDDEN_OWNERSHIP);

    const forbiddenSection = await request(app.getHttpServer())
      .post(`/api/v1/courses/${courseAId}/sections`)
      .set('Authorization', `Bearer ${instructorBToken}`)
      .send({ titleAr: 'Unauthorized Section' })
      .expect(403);
    expect(forbiddenSection.body.error.code).toBe(ApiErrorCode.AUTH_FORBIDDEN_OWNERSHIP);

    // Delegated ASSISTANT permissions: grant ONLY MANAGE_LESSONS for Instructor A
    const assistPhone = `+20122${runId}`;
    const assistUserRes = await request(app.getHttpServer())
      .post('/api/v1/users')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({
        fullName: 'مساعد كيمياء',
        phone: assistPhone,
        password: 'Assistant!2026',
        roles: ['ASSISTANT'],
      })
      .expect(201);
    assistantUserId = assistUserRes.body.data.id;

    await request(app.getHttpServer())
      .post(`/api/v1/instructors/${instructorAId}/assistants`)
      .set('Authorization', `Bearer ${instructorAToken}`)
      .send({
        assistantUserId,
        permissions: [AssistantPermission.MANAGE_LESSONS],
      })
      .expect(201);

    assistantToken = (
      await request(app.getHttpServer())
        .post('/api/v1/auth/login')
        .send({ identifier: assistPhone, password: 'Assistant!2026' })
        .expect(200)
    ).body.data.accessToken;

    // Assistant CAN update Instructor A's lesson
    await request(app.getHttpServer())
      .patch(`/api/v1/lessons/${lessonAId}`)
      .set('Authorization', `Bearer ${assistantToken}`)
      .send({ descriptionAr: 'تحديث بواسطة المساعد المعتمد' })
      .expect(200);

    // Assistant CANNOT create a section (MANAGE_SECTIONS not granted)
    const assistForbidden = await request(app.getHttpServer())
      .post(`/api/v1/courses/${courseAId}/sections`)
      .set('Authorization', `Bearer ${assistantToken}`)
      .send({ titleAr: 'Should Fail' })
      .expect(403);
    expect(assistForbidden.body.error.code).toBe(ApiErrorCode.AUTH_FORBIDDEN_OWNERSHIP);
  });

  // 5. Manual payment verification + course-specific enrollment approval + single-device binding
  it('5. approves student with course-specific enrollment only and binds first device', async () => {
    // Admin records manual payment & verifies it
    const paymentRes = await request(app.getHttpServer())
      .post('/api/v1/payments')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({
        studentId: student1Id,
        courseId: courseAId,
        amount: '450.00',
        paymentMethod: 'VODAFONE_CASH',
        reference: `VF-${runId}`,
      })
      .expect(201);
    const paymentId = paymentRes.body.data.id;

    await request(app.getHttpServer())
      .patch(`/api/v1/payments/${paymentId}/verify`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ verificationStatus: 'VERIFIED', note: 'Verified via Vodafone Cash ledger' })
      .expect(200);

    // Approve student account and grant ONLY Course A (expires in 30 days)
    const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();
    const approveRes = await request(app.getHttpServer())
      .post(`/api/v1/approvals/students/${student1Id}/approve`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({
        note: 'Payment verified',
        enrollments: [{ courseId: courseAId, expiresAt, paymentRecordId: paymentId }],
      })
      .expect(201);

    expect(approveRes.body.data.student.status).toBe(UserStatus.ACTIVE);
    expect(approveRes.body.data.enrollments).toHaveLength(1);
    student1EnrollmentAId = approveRes.body.data.enrollments[0].id;

    // Student logs in from Device 1 -> binds Device 1 cleanly
    const loginRes = await loginStudentWithDevice(student1Phone, student1Password, student1Device1);
    expect(loginRes.status).toBe(200);
    student1Device1Token = loginRes.body.data.accessToken;
    expect(loginRes.body.data.deviceBinding.appInstanceId).toBe(student1Device1.appInstanceId);

    // Student CAN access enrolled Course A lesson on bound Device 1
    await request(app.getHttpServer())
      .get(`/api/v1/lessons/${lessonAId}`)
      .set('Authorization', `Bearer ${student1Device1Token}`)
      .set(API_HEADERS.APP_INSTANCE_ID, student1Device1.appInstanceId)
      .expect(200);

    // Student CANNOT access unassigned Course B lesson -> 403 ENROLLMENT_REQUIRED
    const courseBCheck = await request(app.getHttpServer())
      .get(`/api/v1/lessons/${lessonBId}`)
      .set('Authorization', `Bearer ${student1Device1Token}`)
      .set(API_HEADERS.APP_INSTANCE_ID, student1Device1.appInstanceId)
      .expect(403);
    expect(courseBCheck.body.error.code).toBe(ApiErrorCode.ENROLLMENT_REQUIRED);

    // Student CANNOT call protected route without X-App-Instance-Id -> 403 DEVICE_NOT_BOUND
    const missingDeviceHdr = await request(app.getHttpServer())
      .get(`/api/v1/lessons/${lessonAId}`)
      .set('Authorization', `Bearer ${student1Device1Token}`)
      .expect(403);
    expect(missingDeviceHdr.body.error.code).toBe(ApiErrorCode.DEVICE_NOT_BOUND);
  });

  // 6. Second-device detection (HOLD_FOR_ADMIN_APPROVAL), open alert video block, and KEEP_BLOCKED
  it('6. detects second device, blocks video while alert is open, and resolves with KEEP_BLOCKED', async () => {
    const intruderIphone = createTestDevice({
      platform: DevicePlatform.IOS,
      deviceManufacturer: 'Apple',
      deviceModel: 'iPhone 15 Pro',
      osVersion: '18.1',
    });

    const attemptRes = await loginStudentWithDevice(
      student1Phone,
      student1Password,
      intruderIphone,
    );
    expect(attemptRes.status).toBe(403);
    expect(attemptRes.body.error.code).toBe(ApiErrorCode.DEVICE_UNRECOGNIZED_HOLD);
    expect(attemptRes.body.error.details.eventType).toBe(SecurityAlertEventType.SECOND_DEVICE);
    expect(attemptRes.body.error.details.riskScore).toBeGreaterThanOrEqual(75);
    secondDeviceAlertId = attemptRes.body.error.details.alertId;

    // While security alert is OPEN, new video authorization is blocked!
    const blockedPlayback = await request(app.getHttpServer())
      .post(`/api/v1/video/lessons/${lessonAId}/online-authorization`)
      .set('Authorization', `Bearer ${student1Device1Token}`)
      .set(API_HEADERS.APP_INSTANCE_ID, student1Device1.appInstanceId)
      .expect(403);
    expect(blockedPlayback.body.error.code).toBe(ApiErrorCode.VIDEO_PLAYBACK_BLOCKED_OPEN_ALERT);

    // Admin inspects alert detail
    const detailRes = await request(app.getHttpServer())
      .get(`/api/v1/security-alerts/${secondDeviceAlertId}`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .expect(200);
    expect(detailRes.body.data.status).toBe(SecurityAlertStatus.OPEN);
    expect(detailRes.body.data.existingBinding.appInstanceId).toBe(student1Device1.appInstanceId);

    // Admin resolves with KEEP_BLOCKED -> preserves Device 1 & appends AdminAction
    const keepRes = await request(app.getHttpServer())
      .post(`/api/v1/security-alerts/${secondDeviceAlertId}/actions/keep-blocked`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ reason: 'Confirmed unauthorized second device attempt by friend' })
      .expect(201);
    expect(keepRes.body.data.status).toBe(SecurityAlertStatus.BLOCKED);

    // Device 1 can now authorize online video playback & issue an offline license
    const playbackRes = await request(app.getHttpServer())
      .post(`/api/v1/video/lessons/${lessonAId}/online-authorization`)
      .set('Authorization', `Bearer ${student1Device1Token}`)
      .set(API_HEADERS.APP_INSTANCE_ID, student1Device1.appInstanceId)
      .expect(201);
    expect(playbackRes.body.data.watermark.maskedPhone).toContain('***');
    expect(playbackRes.body.data.watermark.signature).toMatch(/^[a-f0-9]{64}$/);
    expect(JSON.stringify(playbackRes.body)).not.toContain('VDOCIPHER_API_SECRET');

    const offlineRes = await request(app.getHttpServer())
      .post('/api/v1/offline-licenses/request')
      .set('Authorization', `Bearer ${student1Device1Token}`)
      .set(API_HEADERS.APP_INSTANCE_ID, student1Device1.appInstanceId)
      .send({ lessonId: lessonAId })
      .expect(201);
    activeOfflineLicenseId = offlineRes.body.data.licenseId;
    expect(offlineRes.body.data.status).toBe(OfflineLicenseStatus.ISSUED);

    await request(app.getHttpServer())
      .post(`/api/v1/offline-licenses/${activeOfflineLicenseId}/confirm-download`)
      .set('Authorization', `Bearer ${student1Device1Token}`)
      .set(API_HEADERS.APP_INSTANCE_ID, student1Device1.appInstanceId)
      .send({ fileSizeBytes: 52428800 })
      .expect(201);
  });

  // 7. Reinstall suspicion detection + Admin APPROVE_AND_RESET_DEVICE
  it('7. classifies probable reinstall cleanly and executes audited APPROVE_AND_RESET_DEVICE', async () => {
    // End open playback session on Device 1 so it does not look like a concurrent stream
    await prisma.playbackSession.updateMany({
      where: { studentId: student1Id, endedAt: null },
      data: { endedAt: new Date(), terminationReason: 'TEST_CLOSED' },
    });

    // Simulate app reinstall on SAME phone (same platform, same model, same vendorSignal, new instance & key)
    student1Device2 = createTestDevice({
      platform: student1Device1.platform,
      deviceManufacturer: student1Device1.deviceManufacturer,
      deviceModel: student1Device1.deviceModel,
      osVersion: student1Device1.osVersion,
      vendorSignal: student1Device1.vendorSignal,
      attestationToken: 'mock_strong_play_integrity_token',
    });

    const reinstallRes = await loginStudentWithDevice(
      student1Phone,
      student1Password,
      student1Device2,
    );
    expect(reinstallRes.status).toBe(403);
    expect(reinstallRes.body.error.code).toBe(ApiErrorCode.DEVICE_UNRECOGNIZED_HOLD);
    expect(reinstallRes.body.error.details.eventType).toBe(SecurityAlertEventType.REINSTALL);
    expect(reinstallRes.body.error.details.classification).toBe('POSSIBLE_REINSTALL');
    reinstallAlertId = reinstallRes.body.error.details.alertId;

    // Admin approves reset -> old Device 1 revoked, old offline license REVOCATION_PENDING
    const resetRes = await request(app.getHttpServer())
      .post(`/api/v1/security-alerts/${reinstallAlertId}/actions/approve-reset`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ reason: 'Verified legitimate app reinstall with student over support call' })
      .expect(201);
    expect(resetRes.body.data.status).toBe(SecurityAlertStatus.APPROVED);

    // Old Device 1 access token is immediately rejected (DEVICE_REVOKED via Redis + DB)
    const oldTokenCheck = await request(app.getHttpServer())
      .get(`/api/v1/lessons/${lessonAId}`)
      .set('Authorization', `Bearer ${student1Device1Token}`)
      .set(API_HEADERS.APP_INSTANCE_ID, student1Device1.appInstanceId)
      .expect(403);
    expect(oldTokenCheck.body.error.code).toBe(ApiErrorCode.DEVICE_REVOKED);

    // Student cleanly logs in on Device 2 and binds it
    const device2Login = await loginStudentWithDevice(
      student1Phone,
      student1Password,
      student1Device2,
    );
    expect(device2Login.status).toBe(200);
    student1Device2Token = device2Login.body.data.accessToken;
    expect(device2Login.body.data.deviceBinding.appInstanceId).toBe(student1Device2.appInstanceId);
  });

  // 8. Enrollment revocation mid-session + offline license sync cleanup
  it('8. revokes enrollment immediately, terminates active heartbeat, and enforces offline sync revocation', async () => {
    // Open online session + offline license on Device 2
    const playRes = await request(app.getHttpServer())
      .post(`/api/v1/video/lessons/${lessonAId}/online-authorization`)
      .set('Authorization', `Bearer ${student1Device2Token}`)
      .set(API_HEADERS.APP_INSTANCE_ID, student1Device2.appInstanceId)
      .expect(201);
    const sessionId = playRes.body.data.sessionId;

    const offlineLicRes = await request(app.getHttpServer())
      .post('/api/v1/offline-licenses/request')
      .set('Authorization', `Bearer ${student1Device2Token}`)
      .set(API_HEADERS.APP_INSTANCE_ID, student1Device2.appInstanceId)
      .send({ lessonId: lessonAId })
      .expect(201);
    const device2LicenseId = offlineLicRes.body.data.licenseId;

    // Heartbeat succeeds while enrolled
    const hbOk = await request(app.getHttpServer())
      .post(`/api/v1/video/sessions/${sessionId}/heartbeat`)
      .set('Authorization', `Bearer ${student1Device2Token}`)
      .set(API_HEADERS.APP_INSTANCE_ID, student1Device2.appInstanceId)
      .expect(201);
    expect(hbOk.body.data.status).toBe('CONTINUE');

    // Admin revokes enrollment
    await request(app.getHttpServer())
      .post(`/api/v1/enrollments/${student1EnrollmentAId}/revoke`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ reason: 'Refund requested and processed' })
      .expect(201);

    // Active session heartbeat now returns TERMINATE
    const hbTerminated = await request(app.getHttpServer())
      .post(`/api/v1/video/sessions/${sessionId}/heartbeat`)
      .set('Authorization', `Bearer ${student1Device2Token}`)
      .set(API_HEADERS.APP_INSTANCE_ID, student1Device2.appInstanceId)
      .expect(201);
    expect(hbTerminated.body.data.status).toBe('TERMINATE');

    // New playback authorization & offline license renewal are immediately blocked
    const revokedPlay = await request(app.getHttpServer())
      .post(`/api/v1/video/lessons/${lessonAId}/online-authorization`)
      .set('Authorization', `Bearer ${student1Device2Token}`)
      .set(API_HEADERS.APP_INSTANCE_ID, student1Device2.appInstanceId)
      .expect(403);
    expect(revokedPlay.body.error.code).toBe(ApiErrorCode.ENROLLMENT_REVOKED);

    const revokedRenew = await request(app.getHttpServer())
      .post(`/api/v1/offline-licenses/${device2LicenseId}/renew`)
      .set('Authorization', `Bearer ${student1Device2Token}`)
      .set(API_HEADERS.APP_INSTANCE_ID, student1Device2.appInstanceId)
      .expect(403);
    expect(revokedRenew.body.error.code).toBe(ApiErrorCode.OFFLINE_LICENSE_REVOKED);

    // Offline reconnect sync tells app to purge local media and marks REVOKED
    const syncRes = await request(app.getHttpServer())
      .post('/api/v1/offline-licenses/sync')
      .set('Authorization', `Bearer ${student1Device2Token}`)
      .set(API_HEADERS.APP_INSTANCE_ID, student1Device2.appInstanceId)
      .send({ licenseIds: [device2LicenseId] })
      .expect(201);
    expect(syncRes.body.data.licenses[0].status).toBe(OfflineLicenseStatus.REVOKED);
    expect(syncRes.body.data.licenses[0].mustDeleteLocalMedia).toBe(true);
  });

  // 9. PERMANENTLY_BAN, STRICT_AUTO_BAN policy, and immutable audit log trail
  it('9. enforces PERMANENTLY_BAN, STRICT_AUTO_BAN policy, and preserves complete audit trail', async () => {
    // Trigger alert on Student 1 then permanently ban via admin action
    const thirdDevice = createTestDevice({ deviceModel: 'Pixel 9 Pro' });
    const alertRes = await loginStudentWithDevice(student1Phone, student1Password, thirdDevice);
    expect(alertRes.status).toBe(403);
    const banAlertId = alertRes.body.error.details.alertId;

    const banRes = await request(app.getHttpServer())
      .post(`/api/v1/security-alerts/${banAlertId}/actions/permanently-ban`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ reason: 'Repeated confirmed credential sharing' })
      .expect(201);
    expect(banRes.body.data.status).toBe(SecurityAlertStatus.BANNED);

    // Existing valid JWT for Student 1 is immediately blocked via Redis ban cache
    const bannedReq = await request(app.getHttpServer())
      .get('/api/v1/auth/me')
      .set('Authorization', `Bearer ${student1Device2Token}`)
      .expect(403);
    expect(bannedReq.body.error.code).toBe(ApiErrorCode.AUTH_ACCOUNT_BANNED);

    // Switch platform policy to STRICT_AUTO_BAN and test automatic ban on second student
    await request(app.getHttpServer())
      .patch('/api/v1/settings/security-policy')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ deviceSecurityMode: DeviceSecurityMode.STRICT_AUTO_BAN })
      .expect(200);

    const s2Phone = `+20112${runId}`;
    const s2Pass = 'StrictTest!2026';
    const s2Reg = await request(app.getHttpServer())
      .post('/api/v1/auth/students/register')
      .send({
        fullName: 'طالب اختبار الحظر التلقائي',
        phone: s2Phone,
        password: s2Pass,
        university: 'جامعة عين شمس',
        academicYear: 'الفرقة الأولى',
      })
      .expect(201);
    const s2Id = s2Reg.body.data.user.id;

    await request(app.getHttpServer())
      .post(`/api/v1/approvals/students/${s2Id}/approve`)
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .send({ note: 'Approved for strict mode test' })
      .expect(201);

    const s2Device1 = createTestDevice({ deviceModel: 'Xiaomi 14' });
    const s2Login1 = await loginStudentWithDevice(s2Phone, s2Pass, s2Device1);
    expect(s2Login1.status).toBe(200);

    const s2Device2 = createTestDevice({ deviceModel: 'OnePlus 12' });
    const s2AutoBan = await loginStudentWithDevice(s2Phone, s2Pass, s2Device2);
    expect(s2AutoBan.status).toBe(403);
    expect(s2AutoBan.body.error.code).toBe(ApiErrorCode.DEVICE_AUTO_BANNED);

    // Verify audit logs captured all critical actions
    const auditRes = await request(app.getHttpServer())
      .get('/api/v1/audit-logs?limit=50')
      .set('Authorization', `Bearer ${adminAccessToken}`)
      .expect(200);

    const actions = new Set<string>(auditRes.body.data.map((row: { action: string }) => row.action));
    expect(actions.has('STUDENT_REGISTERED')).toBe(true);
    expect(actions.has('STUDENT_ACCOUNT_APPROVED')).toBe(true);
    expect(actions.has('DEVICE_BOUND')).toBe(true);
    expect(actions.has('SECURITY_ALERT_CREATED')).toBe(true);
    expect(actions.has('SECURITY_ALERT_APPROVE_AND_RESET_DEVICE')).toBe(true);
    expect(actions.has('SECURITY_ALERT_PERMANENTLY_BAN')).toBe(true);
    expect(actions.has('ENROLLMENT_REVOKED')).toBe(true);
    expect(actions.has('SECURITY_POLICY_UPDATED')).toBe(true);
    expect(actions.has('DEVICE_STRICT_AUTO_BAN')).toBe(true);
  });
});
