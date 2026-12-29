import { type DynamicModule, Inject, Logger, Module, type OnApplicationShutdown } from "@nestjs/common";
import { type AmqpConnectionManager, connect } from "amqp-connection-manager";
import pg from "pg";
import type { ServiceEnv } from "./env.js";
import { HEALTH_CHECKS, HealthController, type HealthChecks, SERVICE_NAME } from "./health.controller.js";

export const DATABASE = Symbol("DATABASE");
export const BROKER = Symbol("BROKER");

/** The database pool, the broker connection and the health endpoints every service needs. */
@Module({})
export class InfrastructureModule implements OnApplicationShutdown {
  constructor(
    @Inject(DATABASE) private readonly database: pg.Pool,
    @Inject(BROKER) private readonly broker: AmqpConnectionManager,
  ) {}

  static forService(service: string, env: ServiceEnv): DynamicModule {
    const logger = new Logger(service);
    return {
      module: InfrastructureModule,
      global: true,
      controllers: [HealthController],
      providers: [
        { provide: SERVICE_NAME, useValue: service },
        {
          provide: DATABASE,
          useFactory: () => {
            const pool = new pg.Pool({ connectionString: env.DATABASE_URL, connectionTimeoutMillis: 2000 });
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
          provide: HEALTH_CHECKS,
          inject: [DATABASE, BROKER],
          useFactory: (database: pg.Pool, broker: AmqpConnectionManager): HealthChecks => ({
            postgres: async () => void (await database.query("select 1")),
            rabbitmq: async () => {
              if (!broker.isConnected()) throw new Error("not connected");
            },
          }),
        },
      ],
      exports: [DATABASE, BROKER],
    };
  }

  async onApplicationShutdown() {
    await Promise.all([this.broker.close(), this.database.end()]);
  }
}
