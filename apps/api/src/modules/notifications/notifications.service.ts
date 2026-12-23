import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { InjectQueue } from '@nestjs/bullmq';
import { NotificationType, Prisma, RoleName, UserStatus } from '@prisma/client';
import { Queue } from 'bullmq';
import { ApiErrorCode } from '@coursatak/api-contracts';
import { DomainException } from '../../common/exceptions/domain.exception';
import { buildCursorMeta, clampLimit, decodeCursor } from '../../common/utils/pagination.util';
import { PrismaService } from '../../database/prisma.service';
import {
  NotificationDispatchJob,
  QUEUE_NAMES,
  SecurityAlertDispatchJob,
} from '../../jobs/queue.constants';
import { NotificationsGateway } from './notifications.gateway';
import { SecurityAlertsGateway } from './security-alerts.gateway';

export interface CreateNotificationInput {
  userId: string;
  type: NotificationType;
  titleAr: string;
  titleEn?: string;
  bodyAr: string;
  bodyEn?: string;
  payload?: Prisma.InputJsonValue;
  priority?: 'NORMAL' | 'HIGH';
}

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly securityGateway: SecurityAlertsGateway,
    private readonly notificationsGateway: NotificationsGateway,
    @InjectQueue(QUEUE_NAMES.SECURITY_ALERTS)
    private readonly securityAlertsQueue: Queue<SecurityAlertDispatchJob>,
    @InjectQueue(QUEUE_NAMES.NOTIFICATIONS)
    private readonly notificationsQueue: Queue<NotificationDispatchJob>,
  ) {}

  /**
   * Persist-before-dispatch pattern:
   * 1. Persist notification row in PostgreSQL (accepts optional tx to commit atomically).
   * 2. Call dispatchPersistedNotification() after transaction commits.
   */
  async persist(input: CreateNotificationInput, tx?: Prisma.TransactionClient) {
    const db = tx ?? this.prisma;
    return db.notification.create({
      data: {
        userId: input.userId,
        type: input.type,
        titleAr: input.titleAr,
        titleEn: input.titleEn ?? null,
        bodyAr: input.bodyAr,
        bodyEn: input.bodyEn ?? null,
        payload: input.payload ?? {},
      },
    });
  }

  async createAndDispatch(input: CreateNotificationInput) {
    const record = await this.persist(input);
    await this.dispatchPersistedNotification(record, input.priority ?? 'NORMAL');
    return record;
  }

  async dispatchPersistedNotification(
    record: {
      id: string;
      userId: string;
      type: NotificationType;
      titleAr: string;
      titleEn: string | null;
      bodyAr: string;
      bodyEn: string | null;
      payload: Prisma.JsonValue;
      createdAt: Date;
    },
    priority: 'NORMAL' | 'HIGH' = 'NORMAL',
  ): Promise<void> {
    try {
      const unreadCount = await this.prisma.notification.count({
        where: { userId: record.userId, readAt: null },
      });

      this.notificationsGateway.emitUserNotification(record.userId, {
        id: record.id,
        type: record.type,
        titleAr: record.titleAr,
        titleEn: record.titleEn,
        bodyAr: record.bodyAr,
        bodyEn: record.bodyEn,
        payload: record.payload,
        unreadCount,
        createdAt: record.createdAt.toISOString(),
      });

      await this.notificationsQueue.add(
        'dispatch-notification',
        {
          notificationId: record.id,
          userId: record.userId,
          titleAr: record.titleAr,
          titleEn: record.titleEn,
          bodyAr: record.bodyAr,
          bodyEn: record.bodyEn,
          priority,
          payload: (record.payload as Record<string, unknown>) ?? {},
        },
        {
          attempts: 5,
          backoff: { type: 'exponential', delay: 2000 },
          removeOnComplete: 500,
          removeOnFail: 1000,
        },
      );
    } catch (err: unknown) {
      this.logger.error(
        `Async dispatch failed for notification ${record.id} (already persisted in DB): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  async notifyAdminsOfSecurityAlert(job: SecurityAlertDispatchJob): Promise<void> {
    try {
      // Persist in-app notifications for all active ADMIN & SUPER_ADMIN users first
      const admins = await this.prisma.user.findMany({
        where: {
          status: UserStatus.ACTIVE,
          deletedAt: null,
          userRoles: {
            some: { role: { name: { in: [RoleName.SUPER_ADMIN, RoleName.ADMIN] } } },
          },
        },
        select: { id: true },
      });

      if (admins.length > 0) {
        await this.prisma.notification.createMany({
          data: admins.map((a) => ({
            userId: a.id,
            type: NotificationType.SECURITY_ALERT,
            titleAr: `تنبيه أمني: ${job.eventType} (${job.studentName})`,
            titleEn: `Security Alert: ${job.eventType} (${job.studentName})`,
            bodyAr: `محاولة دخول غير مصرح بها من جهاز ${job.deviceModel ?? 'غير معروف'} (${job.ipAddress}) — درجة الخطورة ${job.riskScore}`,
            bodyEn: `Unrecognized device attempt from ${job.deviceModel ?? 'unknown'} (${job.ipAddress}) — risk score ${job.riskScore}`,
            payload: { alertId: job.alertId, studentId: job.studentId, riskScore: job.riskScore },
          })),
        });
      }

      this.securityGateway.emitAlertCreated({ ...job });

      await this.securityAlertsQueue.add('dispatch-security-alert', job, {
        priority: 1,
        attempts: 5,
        backoff: { type: 'exponential', delay: 1500 },
        removeOnComplete: 500,
        removeOnFail: 1000,
      });
    } catch (err: unknown) {
      this.logger.error(
        `Security alert dispatch error for alert ${job.alertId} (already persisted in DB): ${
          err instanceof Error ? err.message : String(err)
        }`,
      );
    }
  }

  emitSecurityAlertResolved(payload: Record<string, unknown>): void {
    this.securityGateway.emitAlertResolved(payload);
  }

  async listForUser(userId: string, cursor?: string, limit?: number) {
    const safeLimit = clampLimit(limit);
    const decoded = decodeCursor(cursor);

    const [unreadCount, rows] = await Promise.all([
      this.prisma.notification.count({ where: { userId, readAt: null } }),
      this.prisma.notification.findMany({
        where: {
          userId,
          ...(decoded
            ? {
                OR: [
                  { createdAt: { lt: decoded.createdAt } },
                  { createdAt: decoded.createdAt, id: { lt: decoded.id } },
                ],
              }
            : {}),
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        take: safeLimit + 1,
      }),
    ]);

    const { items, pagination } = buildCursorMeta(rows, safeLimit);
    return { items, pagination, unreadCount };
  }

  async markRead(userId: string, notificationId: string) {
    const existing = await this.prisma.notification.findUnique({ where: { id: notificationId } });
    if (!existing || existing.userId !== userId) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }
    return this.prisma.notification.update({
      where: { id: notificationId },
      data: { readAt: existing.readAt ?? new Date() },
    });
  }

  async markAllRead(userId: string) {
    const res = await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { updatedCount: res.count };
  }
}
