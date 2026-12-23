import { Injectable, Logger } from '@nestjs/common';
import { DispatchNotificationMessage, NotificationChannelPort } from './notification-channel.port';

@Injectable()
export class LoggingNotificationAdapter implements NotificationChannelPort {
  private readonly logger = new Logger(LoggingNotificationAdapter.name);

  async sendPush(msg: DispatchNotificationMessage): Promise<void> {
    this.logger.log(
      `[PUSH:${msg.priority}] user=${msg.recipientUserId} title="${msg.titleEn ?? msg.titleAr}"`,
    );
  }

  async sendEmail(msg: DispatchNotificationMessage): Promise<void> {
    if (!msg.recipientEmail) {
      return;
    }
    this.logger.log(
      `[EMAIL:${msg.priority}] to=${msg.recipientEmail} subject="${msg.titleEn ?? msg.titleAr}"`,
    );
  }
}
