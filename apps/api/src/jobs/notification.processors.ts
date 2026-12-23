import { Inject, Injectable, Logger } from '@nestjs/common';
import { Processor, WorkerHost } from '@nestjs/bullmq';
import { RoleName, UserStatus } from '@prisma/client';
import { Job } from 'bullmq';
import { PrismaService } from '../database/prisma.service';
import {
  NOTIFICATION_CHANNEL_PORT,
  NotificationChannelPort,
} from '../integrations/push-provider/notification-channel.port';
import {
  NotificationDispatchJob,
  QUEUE_NAMES,
  SecurityAlertDispatchJob,
} from './queue.constants';

@Injectable()
@Processor(QUEUE_NAMES.SECURITY_ALERTS)
export class SecurityAlertsProcessor extends WorkerHost {
  private readonly logger = new Logger(SecurityAlertsProcessor.name);

  constructor(
    private readonly prisma: PrismaService,
    @Inject(NOTIFICATION_CHANNEL_PORT)
    private readonly channel: NotificationChannelPort,
  ) {
    super();
  }

  async process(job: Job<SecurityAlertDispatchJob>): Promise<void> {
    const admins = await this.prisma.user.findMany({
      where: {
        status: UserStatus.ACTIVE,
        deletedAt: null,
        userRoles: { some: { role: { name: { in: [RoleName.SUPER_ADMIN, RoleName.ADMIN] } } } },
      },
      select: { id: true, email: true, phone: true },
    });

    for (const admin of admins) {
      await this.channel.sendPush({
        recipientUserId: admin.id,
        recipientEmail: admin.email,
        recipientPhone: admin.phone,
        titleAr: `تنبيه أمني عاجل: ${job.data.eventType}`,
        titleEn: `Urgent Security Alert: ${job.data.eventType}`,
        bodyAr: `الطالب ${job.data.studentName} — درجة الخطورة ${job.data.riskScore}`,
        bodyEn: `Student ${job.data.studentName} — risk score ${job.data.riskScore}`,
        priority: 'HIGH',
        data: { alertId: job.data.alertId },
      });
      await this.channel.sendEmail({
        recipientUserId: admin.id,
        recipientEmail: admin.email,
        recipientPhone: admin.phone,
        titleAr: `تنبيه أمني عاجل: ${job.data.eventType}`,
        titleEn: `Urgent Security Alert: ${job.data.eventType}`,
        bodyAr: `محاولة دخول من جهاز ${job.data.deviceModel ?? 'غير معروف'} (${job.data.ipAddress})`,
        bodyEn: `Attempt from ${job.data.deviceModel ?? 'unknown'} (${job.data.ipAddress})`,
        priority: 'HIGH',
        data: { alertId: job.data.alertId },
      });
    }

    this.logger.debug(`Processed security alert dispatch job ${job.id} for alert ${job.data.alertId}`);
  }
}

@Injectable()
@Processor(QUEUE_NAMES.NOTIFICATIONS)
export class NotificationsProcessor extends WorkerHost {
  constructor(
    private readonly prisma: PrismaService,
    @Inject(NOTIFICATION_CHANNEL_PORT)
    private readonly channel: NotificationChannelPort,
  ) {
    super();
  }

  async process(job: Job<NotificationDispatchJob>): Promise<void> {
    const user = await this.prisma.user.findUnique({
      where: { id: job.data.userId },
      select: { id: true, email: true, phone: true },
    });
    if (!user) {
      return;
    }

    await this.channel.sendPush({
      recipientUserId: user.id,
      recipientEmail: user.email,
      recipientPhone: user.phone,
      titleAr: job.data.titleAr,
      titleEn: job.data.titleEn,
      bodyAr: job.data.bodyAr,
      bodyEn: job.data.bodyEn,
      priority: job.data.priority,
      data: job.data.payload,
    });
  }
}
