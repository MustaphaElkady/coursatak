import { Global, Module } from '@nestjs/common';
import { UsersModule } from '../users/users.module';
import { InstructorsController } from './instructors.controller';
import { InstructorsService } from './instructors.service';
import { OwnershipService } from './ownership.service';

@Global()
@Module({
  imports: [UsersModule],
  controllers: [InstructorsController],
  providers: [InstructorsService, OwnershipService],
  exports: [InstructorsService, OwnershipService],
})
export class InstructorsModule {}
