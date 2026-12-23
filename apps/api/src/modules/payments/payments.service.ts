import { HttpStatus, Inject, Injectable } from '@nestjs/common';
import { PaymentVerificationStatus, Prisma, RoleName } from '@prisma/client';
import { ApiErrorCode } from '@coursatak/api-contracts';
import { DomainException } from '../../common/exceptions/domain.exception';
import { AuthenticatedUser } from '../../common/types/authenticated-user.type';
import { buildPageMeta, clampLimit } from '../../common/utils/pagination.util';
import { PrismaService } from '../../database/prisma.service';
import {
  PAYMENT_VERIFICATION_PORT,
  PaymentVerificationPort,
} from '../../integrations/payment-verification/payment-verification.port';
import {
  STORAGE_PROVIDER_PORT,
  StorageProviderPort,
} from '../../integrations/storage-provider/storage-provider.port';
import { AuditLogsService } from '../audit-logs/audit-logs.service';

@Injectable()
export class PaymentsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly auditLogs: AuditLogsService,
    @Inject(STORAGE_PROVIDER_PORT)
    private readonly storage: StorageProviderPort,
    @Inject(PAYMENT_VERIFICATION_PORT)
    private readonly paymentVerifier: PaymentVerificationPort,
  ) {}

  async createReceiptUploadUrl(fileName: string, contentType: string, actor: AuthenticatedUser) {
    const allowedTypes = ['image/jpeg', 'image/png', 'image/webp', 'application/pdf'];
    if (!allowedTypes.includes(contentType)) {
      throw new DomainException(ApiErrorCode.VALIDATION_FAILED, HttpStatus.BAD_REQUEST, {
        allowedTypes,
      });
    }
    return this.storage.createPresignedUploadUrl({
      keyPrefix: `receipts/${actor.id}`,
      fileName,
      contentType,
      maxBytes: 10 * 1024 * 1024,
    });
  }

  async submitPayment(
    input: {
      studentId?: string;
      courseId?: string;
      amount: string;
      currency?: string;
      paymentMethod: string;
      reference: string;
      receiptStorageKey?: string;
    },
    actor: AuthenticatedUser,
  ) {
    const isAdmin =
      actor.roles.includes(RoleName.SUPER_ADMIN) || actor.roles.includes(RoleName.ADMIN);
    const targetStudentId = isAdmin && input.studentId ? input.studentId : actor.id;

    const verificationCheck = await this.paymentVerifier.verifyReference({
      paymentMethod: input.paymentMethod,
      reference: input.reference,
      amount: input.amount,
      currency: input.currency ?? 'EGP',
    });

    const initialStatus = verificationCheck.autoVerified
      ? PaymentVerificationStatus.VERIFIED
      : PaymentVerificationStatus.PENDING;

    return this.prisma.$transaction(async (tx) => {
      const record = await tx.paymentRecord.create({
        data: {
          studentId: targetStudentId,
          courseId: input.courseId ?? null,
          amount: new Prisma.Decimal(input.amount),
          currency: input.currency ?? 'EGP',
          paymentMethod: input.paymentMethod.trim(),
          reference: input.reference.trim(),
          receiptStorageKey: input.receiptStorageKey ?? null,
          verificationStatus: initialStatus,
        },
      });

      await this.auditLogs.record(
        {
          actorId: actor.id,
          actorRoles: actor.roles,
          action: 'PAYMENT_RECORD_SUBMITTED',
          targetType: 'PAYMENT_RECORD',
          targetId: record.id,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
          metadata: {
            studentId: targetStudentId,
            courseId: input.courseId ?? null,
            amount: input.amount,
            reference: input.reference,
          },
        },
        tx,
      );

      return record;
    });
  }

  async list(query: {
    page?: number;
    limit?: number;
    studentId?: string;
    verificationStatus?: PaymentVerificationStatus;
    reference?: string;
  }) {
    const page = Math.max(1, query.page || 1);
    const limit = clampLimit(query.limit);
    const where: Prisma.PaymentRecordWhereInput = {
      ...(query.studentId ? { studentId: query.studentId } : {}),
      ...(query.verificationStatus ? { verificationStatus: query.verificationStatus } : {}),
      ...(query.reference
        ? { reference: { contains: query.reference.trim(), mode: 'insensitive' } }
        : {}),
    };

    const [total, items] = await Promise.all([
      this.prisma.paymentRecord.count({ where }),
      this.prisma.paymentRecord.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
        include: {
          student: {
            select: {
              id: true,
              fullName: true,
              phone: true,
              studentProfile: { select: { studentCode: true } },
            },
          },
          course: { select: { id: true, titleAr: true, titleEn: true } },
          verifiedBy: { select: { id: true, fullName: true } },
        },
      }),
    ]);

    return { items, pagination: buildPageMeta(page, limit, total) };
  }

  async listForStudent(studentId: string) {
    return this.prisma.paymentRecord.findMany({
      where: { studentId },
      orderBy: { createdAt: 'desc' },
      include: { course: { select: { id: true, titleAr: true, titleEn: true } } },
    });
  }

  async verifyPayment(
    paymentId: string,
    status: PaymentVerificationStatus,
    note: string | undefined,
    actor: AuthenticatedUser,
  ) {
    const existing = await this.prisma.paymentRecord.findUnique({ where: { id: paymentId } });
    if (!existing) {
      throw new DomainException(ApiErrorCode.RESOURCE_NOT_FOUND, HttpStatus.NOT_FOUND);
    }

    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.paymentRecord.update({
        where: { id: existing.id },
        data: {
          verificationStatus: status,
          verifiedById: actor.id,
          verifiedAt: new Date(),
          verificationNote: note ?? null,
        },
      });

      await this.auditLogs.record(
        {
          actorId: actor.id,
          actorRoles: actor.roles,
          action: 'PAYMENT_VERIFICATION_DECIDED',
          targetType: 'PAYMENT_RECORD',
          targetId: existing.id,
          ipAddress: actor.ipAddress,
          requestId: actor.requestId,
          metadata: {
            previousStatus: existing.verificationStatus,
            newStatus: status,
            note: note ?? null,
          },
        },
        tx,
      );

      return updated;
    });
  }
}
