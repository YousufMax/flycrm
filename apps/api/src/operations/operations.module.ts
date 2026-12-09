import { Module } from '@nestjs/common';
import {
  OperationsController,
  PublicOperationsTrackController,
} from './operations.controller';
import { OperationsService } from './operations.service';

@Module({
  controllers: [OperationsController, PublicOperationsTrackController],
  providers: [OperationsService],
  exports: [OperationsService],
})
export class OperationsModule {}
