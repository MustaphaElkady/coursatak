import { Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { ConfigModule } from '@nestjs/config';
import { APP_FILTER, APP_GUARD, APP_INTERCEPTOR } from '@nestjs/core';
import { ScheduleModule } from '@nestjs/schedule';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { GlobalExceptionFilter } from './common/filters/global-exception.filter';
import { DeviceBindingGuard } from './common/guards/device-binding.guard';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { ResponseEnvelopeInterceptor } from './common/interceptors/response-envelope.interceptor';
import { AppConfigService } from './config/app-config.service';
import { validateEnv } from './config/env.schema';
import { PrismaModule } from './database/prisma.module';
import { RedisModule } from './database/redis.module';
import { HealthController } from './health/health.controller';
import { AttestationModule } from './integrations/attestation/attestation.module';
import { DrmProviderModule } from './integrations/drm-provider/drm-provider.module';
import { PaymentVerificationModule } from './integrations/payment-verification/payment-verification.module';
import { PushProviderModule } from './integrations/push-provider/push-provider.module';
import { StorageProviderModule } from './integrations/storage-provider/storage-provider.module';
import { ApprovalsModule } from './modules/approvals/approvals.module';
import { AuditLogsModule } from './modules/audit-logs/audit-logs.module';
import { AuthModule } from './modules/auth/auth.module';
import { CoursesModule } from './modules/courses/courses.module';
import { DevicesModule } from './modules/devices/devices.module';
import { DocumentsModule } from './modules/documents/documents.module';
import { EnrollmentsModule } from './modules/enrollments/enrollments.module';
import { InstructorsModule } from './modules/instructors/instructors.module';
import { LessonsModule } from './modules/lessons/lessons.module';
import { NotificationsModule } from './modules/notifications/notifications.module';
import { OfflineLicensesModule } from './modules/offline-licenses/offline-licenses.module';
import { PaymentsModule } from './modules/payments/payments.module';
import { RolesModule } from './modules/roles/roles.module';
import { SectionsModule } from './modules/sections/sections.module';
import { SecurityAlertsModule } from './modules/security-alerts/security-alerts.module';
import { SettingsModule } from './modules/settings/settings.module';
import { StudentsModule } from './modules/students/students.module';
import { SubjectsModule } from './modules/subjects/subjects.module';
import { UsersModule } from './modules/users/users.module';
import { VideoModule } from './modules/video/video.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
      envFilePath: ['.env', '../../.env', '../../.env.example'],
    }),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRootAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => [
        {
          ttl: config.get('THROTTLE_DEFAULT_TTL_MS'),
          limit: config.get('THROTTLE_DEFAULT_LIMIT'),
        },
      ],
    }),
    BullModule.forRootAsync({
      inject: [AppConfigService],
      useFactory: (config: AppConfigService) => ({
        connection: {
          host: config.get('REDIS_HOST'),
          port: config.get('REDIS_PORT'),
          password: config.get('REDIS_PASSWORD') || undefined,
          maxRetriesPerRequest: null,
        },
      }),
    }),
    // Core Infrastructure
    PrismaModule,
    RedisModule,
    DrmProviderModule,
    StorageProviderModule,
    PushProviderModule,
    PaymentVerificationModule,
    AttestationModule,
    // 20 Independent Domain Modules
    AuditLogsModule,
    SettingsModule,
    RolesModule,
    UsersModule,
    StudentsModule,
    InstructorsModule,
    NotificationsModule,
    DevicesModule,
    SecurityAlertsModule,
    AuthModule,
    SubjectsModule,
    CoursesModule,
    SectionsModule,
    LessonsModule,
    DocumentsModule,
    PaymentsModule,
    EnrollmentsModule,
    ApprovalsModule,
    VideoModule,
    OfflineLicensesModule,
  ],
  controllers: [HealthController],
  providers: [
    { provide: APP_FILTER, useClass: GlobalExceptionFilter },
    { provide: APP_INTERCEPTOR, useClass: ResponseEnvelopeInterceptor },
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
    { provide: APP_GUARD, useClass: DeviceBindingGuard },
  ],
})
export class AppModule {}
