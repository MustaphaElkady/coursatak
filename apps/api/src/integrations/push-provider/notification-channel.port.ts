export const NOTIFICATION_CHANNEL_PORT = Symbol('NOTIFICATION_CHANNEL_PORT');

export interface DispatchNotificationMessage {
  recipientUserId: string;
  recipientEmail?: string | null;
  recipientPhone?: string | null;
  titleAr: string;
  titleEn?: string | null;
  bodyAr: string;
  bodyEn?: string | null;
  priority: 'NORMAL' | 'HIGH';
  data?: Record<string, unknown>;
}

export interface NotificationChannelPort {
  sendPush(msg: DispatchNotificationMessage): Promise<void>;
  sendEmail(msg: DispatchNotificationMessage): Promise<void>;
}
