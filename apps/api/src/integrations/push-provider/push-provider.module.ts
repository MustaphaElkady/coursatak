import { Global, Module } from '@nestjs/common';
import { LoggingNotificationAdapter } from './logging-notification.adapter';
import { NOTIFICATION_CHANNEL_PORT } from './notification-channel.port';

@Global()
@Module({
  providers: [
    LoggingNotificationAdapter,
    {
      provide: NOTIFICATION_CHANNEL_PORT,
      useExisting: LoggingNotificationAdapter,
    },
  ],
  exports: [NOTIFICATION_CHANNEL_PORT],
})
export class PushProviderModule {}
