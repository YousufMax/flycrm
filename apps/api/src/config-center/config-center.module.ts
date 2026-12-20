import { Module } from '@nestjs/common';
import {
  ConfigCenterController,
  PublicConfigCenterController,
} from './config-center.controller';
import { ConfigCenterService } from './config-center.service';

@Module({
  controllers: [ConfigCenterController, PublicConfigCenterController],
  providers: [ConfigCenterService],
  exports: [ConfigCenterService],
})
export class ConfigCenterModule {}
