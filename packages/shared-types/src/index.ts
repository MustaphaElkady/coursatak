export enum RoleName {
  SUPER_ADMIN = 'SUPER_ADMIN',
  ADMIN = 'ADMIN',
  INSTRUCTOR = 'INSTRUCTOR',
  ASSISTANT = 'ASSISTANT',
  STUDENT = 'STUDENT',
}

export enum UserStatus {
  PENDING = 'PENDING',
  ACTIVE = 'ACTIVE',
  SUSPENDED = 'SUSPENDED',
  BANNED = 'BANNED',
  REJECTED = 'REJECTED',
}

export enum AssistantPermission {
  MANAGE_SECTIONS = 'MANAGE_SECTIONS',
  MANAGE_LESSONS = 'MANAGE_LESSONS',
  MANAGE_MATERIALS = 'MANAGE_MATERIALS',
  VIEW_ENROLLMENTS = 'VIEW_ENROLLMENTS',
}

export enum DeviceSecurityMode {
  HOLD_FOR_ADMIN_APPROVAL = 'HOLD_FOR_ADMIN_APPROVAL',
  STRICT_AUTO_BAN = 'STRICT_AUTO_BAN',
}

export enum AdminSecurityActionType {
  APPROVE_AND_RESET_DEVICE = 'APPROVE_AND_RESET_DEVICE',
  KEEP_BLOCKED = 'KEEP_BLOCKED',
  PERMANENTLY_BAN = 'PERMANENTLY_BAN',
}

export interface SignedWatermarkPayload {
  displayName: string;
  maskedPhone: string;
  studentCode: string;
  sessionTag: string;
  issuedAt: string;
  expiresAt: string;
  signature: string;
}

export interface CursorPaginationMeta {
  mode: 'cursor';
  limit: number;
  nextCursor: string | null;
  hasMore: boolean;
}

export interface PagePaginationMeta {
  mode: 'page';
  page: number;
  limit: number;
  total: number;
  totalPages: number;
}
