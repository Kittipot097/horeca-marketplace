import { type DynamicModule, Inject, Logger, Module, type OnApplicationShutdown, type OnModuleInit } from "@nestjs/common";
import { type AmqpConnectionManager, connect } from "amqp-connection-manager";
import pg from "pg";
import { migrate, type Migration } from "./database.js";
import { demoResetMigration, resetDemo } from "./demo-reset.js";
import type { ServiceEnv } from "./env.js";
import { COMMIT, HEALTH_CHECKS, HealthController, type HealthChecks, SERVICE_NAME } from "./health.controller.js";
import { MessageBus } from "./message-bus.js";
import { outboxMigration } from "./outbox.js";
import { PreparedClient } from "./prepared-client.js";
import { MinuteBudget, WRITE_BUDGET, WriteLimit } from "./write-limit.js";

export const DATABASE = Symbol("DATABASE");
const BROKER = Symbol("BROKER");
const MIGRATIONS = Symbol("MIGRATIONS");
const DEMO_RESET = Symbol("DEMO_RESET");
const RESET_CHECK_MS = 10 * 60_000;

export interface InfrastructureOptions {
  service: string;
  env: ServiceEnv;
  migrations: readonly Migration[];
  /** SQL that puts the demo data back. Runs once a day, and only with `DEMO_RESET` on. */
  demoReset: string;
  /** How often a failing message is delivered again before it goes to the dead queue. */
  maxAttempts?: number;
}

/** The database, the message bus and the health endpoints every service needs. */
@Module({})
export class InfrastructureModule implements OnModuleInit, OnApplicationShutdown {
  private readonly logger = new Logger(InfrastructureModule.name);
  private resetTimer: NodeJS.Timeout | undefined;

  constructor(
    @Inject(DATABASE) private readonly database: pg.Pool,
    @Inject(MIGRATIONS) private readonly migrations: readonly Migration[],
    @Inject(MessageBus) private readonly bus: MessageBus,
    @Inject(DEMO_RESET) private readonly demoReset: string | null,
  ) {}

  static forService({ service, env, migrations, demoReset, maxAttempts }: InfrastructureOptions): DynamicModule {
    const logger = new Logger(service);
    return {
      module: InfrastructureModule,
      global: true,
      controllers: [HealthController],
      providers: [
        { provide: SERVICE_NAME, useValue: service },
        { provide: MIGRATIONS, useValue: [outboxMigration, demoResetMigration, ...migrations] },
        { provide: COMMIT, useValue: env.RENDER_GIT_COMMIT ?? "local" },
        { provide: DEMO_RESET, useValue: env.DEMO_RESET ? demoReset : null },
        { provide: WRITE_BUDGET, useValue: env.WRITES_PER_MINUTE ? new MinuteBudget(env.WRITES_PER_MINUTE) : null },
        WriteLimit,
        {
          provide: DATABASE,
          useFactory: () => {
            const pool = new pg.Pool({ connectionString: env.DATABASE_URL, connectionTimeoutMillis: 5000, Client: PreparedClient });
            // Without a listener, losing an idle connection would crash the process.
            pool.on("error", (error) => logger.warn(`Postgres connection lost: ${error.message}`));
            return pool;
          },
        },
        {
          provide: BROKER,
          useFactory: () => {
            // Reconnects by itself, so a broker restart does not need a service restart.
            const broker = connect([env.RABBITMQ_URL]);
            broker.on("connectFailed", ({ err }) => logger.warn(`RabbitMQ connection failed: ${err.message}`));
            broker.on("disconnect", ({ err }) => logger.warn(`RabbitMQ disconnected: ${err?.message ?? "no reason given"}`));
            return broker;
          },
        },
        {
          provide: MessageBus,
          inject: [BROKER, DATABASE],
          useFactory: (broker: AmqpConnectionManager, database: pg.Pool) => new MessageBus(broker, database, maxAttempts),
        },
        {
          provide: HEALTH_CHECKS,
          inject: [DATABASE, MessageBus],
          useFactory: (database: pg.Pool, bus: MessageBus): HealthChecks => ({
            postgres: async () => void (await database.query("select 1")),
            rabbitmq: async () => {
              if (!bus.isReady()) throw new Error("not ready");
            },
          }),
        },
      ],
      exports: [DATABASE, MessageBus, WRITE_BUDGET, WriteLimit],
    };
  }

  /** A service without its tables is useless, so an unreachable database stops the start. */
  async onModuleInit() {
    await migrate(this.database, this.migrations);
    const { demoReset } = this;
    if (demoReset) {
      await this.reset(demoReset);
      this.resetTimer = setInterval(() => void this.reset(demoReset), RESET_CHECK_MS);
    }
    this.bus.start();
  }

  /** Old demo data is no reason to stop working, so a failure is only logged. */
  private async reset(sql: string) {
    try {
      if (await resetDemo(this.database, sql)) this.logger.log("Demo data was reset");
    } catch (error) {
      this.logger.warn(`Demo reset: ${String(error)}`);
    }
  }

  async onApplicationShutdown() {
    clearInterval(this.resetTimer);
    await this.bus.stop();
    await this.database.end();
  }
}
