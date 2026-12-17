import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  async onModuleInit(): Promise<void> {
    if (process.env.SKIP_DB_CONNECT === 'true' || !process.env.DATABASE_URL) {
      this.logger.warn('DATABASE_URL not configured yet; deferring Prisma connection.');
      return;
    }
    try {
      await this.$connect();
    } catch (err) {
      this.logger.error(
        `Initial Prisma connect failed: ${err instanceof Error ? err.message : String(err)}`,
      );
    }
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
