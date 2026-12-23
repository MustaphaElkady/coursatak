import { Module } from '@nestjs/common';
import { VideoController } from './video.controller';
import { VideoService } from './video.service';
import { WatermarkBuilderService } from './watermark-builder.service';

@Module({
  controllers: [VideoController],
  providers: [VideoService, WatermarkBuilderService],
  exports: [VideoService, WatermarkBuilderService],
})
export class VideoModule {}
