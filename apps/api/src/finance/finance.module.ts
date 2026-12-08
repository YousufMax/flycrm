import { Module } from '@nestjs/common';
import { FinanceController, PublicFinanceVerifyController } from './finance.controller';
import { FinanceService } from './finance.service';

@Module({
  controllers: [FinanceController, PublicFinanceVerifyController],
  providers: [FinanceService],
  exports: [FinanceService],
})
export class FinanceModule {}
