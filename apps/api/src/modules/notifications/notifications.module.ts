import { Global, Module } from '@nestjs/common';
import { BullModule } from '@nestjs/bullmq';
import { JwtModule } from '@nestjs/jwt';
import { QUEUE_NAMES } from '../../jobs/queue.constants';
import { NotificationsProcessor, SecurityAlertsProcessor } from '../../jobs/notification.processors';
import { EntitlementMaintenanceJob } from '../../jobs/entitlement-maintenance.job';
import { NotificationsController } from './notifications.controller';
import { NotificationsGateway } from './notifications.gateway';
import { NotificationsService } from './notifications.service';
import { SecurityAlertsGateway } from './security-alerts.gateway';

@Global()
@Module({
  imports: [
    JwtModule.register({}),
    BullModule.registerQueue(
      { name: QUEUE_NAMES.SECURITY_ALERTS },
      { name: QUEUE_NAMES.NOTIFICATIONS },
    ),
  ],
  controllers: [NotificationsController],
  providers: [
    NotificationsService,
    SecurityAlertsGateway,
    NotificationsGateway,
    SecurityAlertsProcessor,
    NotificationsProcessor,
    EntitlementMaintenanceJob,
  ],
  exports: [NotificationsService, SecurityAlertsGateway, NotificationsGateway],
})
export class NotificationsModule {}
