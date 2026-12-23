import { Global, Module } from '@nestjs/common';
import { EnrollmentsController } from './enrollments.controller';
import { EnrollmentsService } from './enrollments.service';
import { EntitlementVerificationService } from './entitlement-verification.service';

@Global()
@Module({
  controllers: [EnrollmentsController],
  providers: [EnrollmentsService, EntitlementVerificationService],
  exports: [EnrollmentsService, EntitlementVerificationService],
})
export class EnrollmentsModule {}
