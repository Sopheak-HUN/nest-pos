import {
  Inject,
  Injectable,
  Logger,
  OnModuleDestroy,
  OnModuleInit,
} from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import {
  databaseConfig,
  type DatabaseConfig,
} from '../config/database.config.js';
import { PrismaClient } from '../generated/prisma/client.js';
import { softDeleteExtension } from './extensions/soft-delete.extension.js';

const createBaseClient = (config: DatabaseConfig) =>
  new PrismaClient({
    adapter: new PrismaPg({
      connectionString: config.url,
      max: config.poolMax,
      connectionTimeoutMillis: config.connectionTimeoutMs,
      idleTimeoutMillis: config.idleTimeoutMs,
      statement_timeout: config.statementTimeoutMs,
    }),
    log: [
      { emit: 'event', level: 'query' },
      { emit: 'event', level: 'warn' },
      { emit: 'event', level: 'error' },
    ],
  });

const createExtendedClient = (base: BasePrismaClient) =>
  base.$extends(softDeleteExtension);

export type BasePrismaClient = ReturnType<typeof createBaseClient>;
export type ExtendedPrismaClient = ReturnType<typeof createExtendedClient>;

/**
 * The single Prisma client of the process (one connection pool).
 *
 * - `client`: soft-delete aware. Use this everywhere by default.
 * - `withDeleted`: the raw client. Sees soft-deleted rows and performs real
 *   (hard) deletes. Use deliberately: admin restores, GDPR erasure, jobs.
 *
 * Connects on module init and disconnects on shutdown (shutdown hooks are
 * enabled in app.setup.ts so SIGTERM drains the pool cleanly).
 */
@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PrismaService.name);
  private readonly base: BasePrismaClient;
  readonly client: ExtendedPrismaClient;

  constructor(@Inject(databaseConfig.KEY) config: DatabaseConfig) {
    this.base = createBaseClient(config);
    this.base.$on('warn', (event) => this.logger.warn(event.message));
    this.base.$on('error', (event) => this.logger.error(event.message));
    if (config.logQueries) {
      // Parameters are deliberately not logged: they can hold password
      // hashes, token hashes and personal data.
      this.base.$on('query', (event) =>
        this.logger.debug({
          msg: 'SQL query',
          query: event.query,
          durationMs: event.duration,
        }),
      );
    }
    this.client = createExtendedClient(this.base);
  }

  get withDeleted(): BasePrismaClient {
    return this.base;
  }

  async onModuleInit(): Promise<void> {
    await this.base.$connect();
    this.logger.log('Database connection established');
  }

  async onModuleDestroy(): Promise<void> {
    await this.base.$disconnect();
  }
}
