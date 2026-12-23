import { Global, Module } from '@nestjs/common';
import {
  PublicRbacController,
  RbacManagementController,
} from './rbac-management.controller';
import { RbacManagementService } from './rbac-management.service';
import { RbacGuard } from './rbac.guard';

@Global()
@Module({
  controllers: [PublicRbacController, RbacManagementController],
  providers: [RbacGuard, RbacManagementService],
  exports: [RbacGuard, RbacManagementService],
})
export class RbacModule {}
