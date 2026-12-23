export const QUEUE_NAMES = {
  SECURITY_ALERTS: 'security-alerts-dispatch',
  NOTIFICATIONS: 'notifications-dispatch',
} as const;

export interface SecurityAlertDispatchJob {
  alertId: string;
  studentId: string;
  studentName: string;
  studentCode: string | null;
  eventType: string;
  riskScore: number;
  deviceModel: string | null;
  platform: string | null;
  ipAddress: string;
  status: string;
  openAlertCount: number;
  createdAt: string;
}

export interface NotificationDispatchJob {
  notificationId: string;
  userId: string;
  titleAr: string;
  titleEn: string | null;
  bodyAr: string;
  bodyEn: string | null;
  priority: 'NORMAL' | 'HIGH';
  payload: Record<string, unknown>;
}
