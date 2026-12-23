import { Module } from '@nestjs/common';
import { VideoModule } from '../video/video.module';
import { OfflineLicensesController } from './offline-licenses.controller';
import { OfflineLicensesService } from './offline-licenses.service';

@Module({
  imports: [VideoModule],
  controllers: [OfflineLicensesController],
  providers: [OfflineLicensesService],
  exports: [OfflineLicensesService],
})
export class OfflineLicensesModule {}
