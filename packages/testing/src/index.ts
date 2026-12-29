import { PostgreSqlContainer } from "@testcontainers/postgresql";
import { RabbitMQContainer } from "@testcontainers/rabbitmq";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    databaseUrl: string;
    rabbitmqUrl: string;
  }
}

/** Vitest global setup: a throwaway Postgres and RabbitMQ, the same versions as compose.yaml. */
export default async function startContainers(project: TestProject) {
  const [postgres, rabbitmq] = await Promise.all([
    new PostgreSqlContainer("postgres:18-alpine").start(),
    new RabbitMQContainer("rabbitmq:4-management-alpine").start(),
  ]);
  project.provide("databaseUrl", postgres.getConnectionUri());
  project.provide("rabbitmqUrl", rabbitmq.getAmqpUrl());
  return async () => {
    await Promise.all([postgres.stop(), rabbitmq.stop()]);
  };
}

/** Polls until `read` returns something other than undefined. */
export async function eventually<Value>(read: () => Promise<Value | undefined>, timeoutMs = 15_000): Promise<Value> {
  const deadline = Date.now() + timeoutMs;
  for (;;) {
    const value = await read();
    if (value !== undefined) return value;
    if (Date.now() > deadline) throw new Error(`Nothing after ${timeoutMs} ms`);
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
}
