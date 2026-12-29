import { type DynamicModule, Inject, Logger, Module, type OnApplicationShutdown, type OnModuleInit } from "@nestjs/common";
import { type AmqpConnectionManager, connect } from "amqp-connection-manager";
import pg from "pg";
import { migrate, type Migration } from "./database.js";
import type { ServiceEnv } from "./env.js";
import { HEALTH_CHECKS, HealthController, type HealthChecks, SERVICE_NAME } from "./health.controller.js";
import { MessageBus } from "./message-bus.js";
import { outboxMigration } from "./outbox.js";

export const DATABASE = Symbol("DATABASE");
const BROKER = Symbol("BROKER");
const MIGRATIONS = Symbol("MIGRATIONS");

export interface InfrastructureOptions {
  service: string;
  env: ServiceEnv;
  migrations: readonly Migration[];
  /** How often a failing message is delivered again before it goes to the dead queue. */
  maxAttempts?: number;
}

/** The database, the message bus and the health endpoints every service needs. */
@Module({})
export class InfrastructureModule implements OnModuleInit, OnApplicationShutdown {
  constructor(
    @Inject(DATABASE) private readonly database: pg.Pool,
    @Inject(MIGRATIONS) private readonly migrations: readonly Migration[],
    @Inject(MessageBus) private readonly bus: MessageBus,
  ) {}

  static forService({ service, env, migrations, maxAttempts }: InfrastructureOptions): DynamicModule {
    const logger = new Logger(service);
    return {
      module: InfrastructureModule,
      global: true,
      controllers: [HealthController],
      providers: [
        { provide: SERVICE_NAME, useValue: service },
        { provide: MIGRATIONS, useValue: [outboxMigration, ...migrations] },
        {
          provide: DATABASE,
          useFactory: () => {
            const pool = new pg.Pool({ connectionString: env.DATABASE_URL, connectionTimeoutMillis: 5000 });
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
      exports: [DATABASE, MessageBus],
    };
  }

  /** A service without its tables is useless, so an unreachable database stops the start. */
  async onModuleInit() {
    await migrate(this.database, this.migrations);
    this.bus.start();
  }

  async onApplicationShutdown() {
    await this.bus.stop();
    await this.database.end();
  }
}
