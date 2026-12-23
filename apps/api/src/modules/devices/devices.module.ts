import { Module } from '@nestjs/common';
import { DeviceRiskClassifier } from './device-risk.classifier';
import { DevicesController } from './devices.controller';
import { DevicesService } from './devices.service';

@Module({
  controllers: [DevicesController],
  providers: [DeviceRiskClassifier, DevicesService],
  exports: [DeviceRiskClassifier, DevicesService],
})
export class DevicesModule {}
