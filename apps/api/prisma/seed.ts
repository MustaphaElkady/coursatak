import { PrismaClient, RoleName, UserStatus, DeviceSecurityMode } from '@prisma/client';
import * as argon2 from 'argon2';

const prisma = new PrismaClient();

async function main() {
  // 1. Seed platform roles idempotently
  const roles: Array<{ name: RoleName; description: string }> = [
    { name: RoleName.SUPER_ADMIN, description: 'Full platform ownership and security policy authority' },
    { name: RoleName.ADMIN, description: 'Student approvals, enrollments, devices, and security alert operations' },
    { name: RoleName.INSTRUCTOR, description: 'Author and manage own courses, sections, lessons, and materials' },
    { name: RoleName.ASSISTANT, description: 'Explicitly delegated course operations for an assigned instructor' },
    { name: RoleName.STUDENT, description: 'Access actively enrolled courses on a single verified device' },
  ];

  for (const role of roles) {
    await prisma.role.upsert({
      where: { name: role.name },
      update: { description: role.description },
      create: role,
    });
  }

  // 2. Seed default security policy (HOLD_FOR_ADMIN_APPROVAL by default)
  await prisma.securityPolicy.upsert({
    where: { name: 'default' },
    update: {},
    create: {
      name: 'default',
      deviceSecurityMode: DeviceSecurityMode.HOLD_FOR_ADMIN_APPROVAL,
      strictAutoBan: false,
      deviceLimit: 1,
      defaultOfflineLicenseDays: 7,
      onlineAuthTtlSeconds: 300,
      requirePlatformAttestation: true,
      blockPlaybackOnOpenAlert: true,
      maskWatermarkPhone: true,
    },
  });

  // 3. Seed baseline platform settings
  const defaultSettings: Array<{ key: string; value: object; description: string }> = [
    {
      key: 'platform.identity',
      value: { nameAr: 'كورساتك', nameEn: 'Coursatak', defaultLocale: 'ar' },
      description: 'Platform branding and default RTL language settings',
    },
    {
      key: 'platform.maintenance',
      value: { enabled: false, messageAr: '' },
      description: 'Global maintenance mode configuration',
    },
    {
      key: 'platform.support',
      value: { whatsapp: '', email: 'support@coursatak.local' },
      description: 'Support contact details shown on approval & security screens',
    },
  ];

  for (const setting of defaultSettings) {
    await prisma.platformSetting.upsert({
      where: { key: setting.key },
      update: {},
      create: setting,
    });
  }

  // 4. Seed initial Chemistry subject (multi-subject ready, never hardcoded in code)
  await prisma.subject.upsert({
    where: { slug: 'chemistry' },
    update: {},
    create: {
      slug: 'chemistry',
      nameAr: 'الكيمياء',
      nameEn: 'Chemistry',
      descriptionAr: 'مقررات الكيمياء الجامعية — الكيمياء العضوية وغير العضوية والتحليلية والفيزيائية',
      descriptionEn: 'University-level Chemistry courses across organic, inorganic, analytical, and physical chemistry',
      isActive: true,
      sortOrder: 1,
    },
  });

  // 5. Secure Super Admin bootstrap via environment variables only (never hardcoded)
  const adminEmail = process.env.BOOTSTRAP_SUPER_ADMIN_EMAIL?.trim().toLowerCase();
  const adminPhone = process.env.BOOTSTRAP_SUPER_ADMIN_PHONE?.trim();
  const adminPassword = process.env.BOOTSTRAP_SUPER_ADMIN_PASSWORD;
  const adminName = process.env.BOOTSTRAP_SUPER_ADMIN_NAME?.trim() || 'Super Admin';

  if (adminPhone && adminPassword) {
    const superAdminRole = await prisma.role.findUniqueOrThrow({
      where: { name: RoleName.SUPER_ADMIN },
    });

    const existingSuperAdmin = await prisma.user.findFirst({
      where: {
        deletedAt: null,
        userRoles: { some: { roleId: superAdminRole.id } },
      },
    });

    if (!existingSuperAdmin) {
      const passwordHash = await argon2.hash(adminPassword, {
        type: argon2.argon2id,
        memoryCost: 65536,
        timeCost: 3,
        parallelism: 1,
      });

      const created = await prisma.user.create({
        data: {
          fullName: adminName,
          phone: adminPhone,
          email: adminEmail || null,
          passwordHash,
          status: UserStatus.ACTIVE,
          approvedAt: new Date(),
          userRoles: {
            create: { roleId: superAdminRole.id },
          },
        },
      });

      await prisma.auditLog.create({
        data: {
          actorId: null,
          actorRoles: ['SYSTEM'],
          action: 'BOOTSTRAP_SUPER_ADMIN_CREATED',
          targetType: 'USER',
          targetId: created.id,
          metadata: { phone: adminPhone, email: adminEmail || null },
        },
      });

      console.log(`Bootstrapped initial SUPER_ADMIN account (${created.id}).`);
    } else {
      console.log(`SUPER_ADMIN account already exists (${existingSuperAdmin.id}); skipping bootstrap.`);
    }
  } else {
    console.log('BOOTSTRAP_SUPER_ADMIN_PHONE/PASSWORD not provided; skipping Super Admin bootstrap.');
  }

  console.log('Database seed completed successfully.');
}

main()
  .catch((err) => {
    console.error('Seed failed:', err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
