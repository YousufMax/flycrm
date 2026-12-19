import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';

function resolveServerlessDatabaseUrl(): string | undefined {
  const base = process.env.DATABASE_URL_POOLED || process.env.DATABASE_URL;
  if (!base) return undefined;
  if (!process.env.VERCEL) return base;
  try {
    const parsed = new URL(base);
    if (!parsed.searchParams.has('connection_limit')) {
      parsed.searchParams.set('connection_limit', '1');
    }
    if (!parsed.searchParams.has('pool_timeout')) {
      parsed.searchParams.set('pool_timeout', '20');
    }
    return parsed.toString();
  } catch {
    return base;
  }
}

@Injectable()
export class PrismaService
  extends PrismaClient
  implements OnModuleInit, OnModuleDestroy
{
  private readonly logger = new Logger(PrismaService.name);

  constructor() {
    const url = resolveServerlessDatabaseUrl();
    super(
      url
        ? {
            datasources: {
              db: { url },
            },
          }
        : undefined,
    );
  }

  async onModuleInit(): Promise<void> {
    if (process.env.SKIP_DB_CONNECT === 'true' || !resolveServerlessDatabaseUrl()) {
      this.logger.warn('DATABASE_URL not configured yet; deferring Prisma connection.');
      return;
    }
    // On Vercel serverless, let Prisma connect lazily per query through the pooler
    if (process.env.VERCEL) return;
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
