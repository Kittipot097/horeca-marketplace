import { NestFactory } from "@nestjs/core";
import { expect, it } from "vitest";
import { OrderingModule } from "./app.module.js";

it("stays alive but reports not ready when its database and broker are unreachable", async () => {
  // Port 1 refuses connections, so both dependencies are down.
  const env = { PORT: 0, DATABASE_URL: "postgres://x:x@127.0.0.1:1/x", RABBITMQ_URL: "amqp://127.0.0.1:1" };
  const app = await NestFactory.create(OrderingModule.forEnv(env), { logger: false });
  await app.listen(0, "127.0.0.1");
  try {
    const url = await app.getUrl();
    expect((await fetch(`${url}/health/live`)).status).toBe(200);
    const ready = await fetch(`${url}/health/ready`);
    expect(ready.status).toBe(503);
    expect(await ready.json()).toEqual({ service: "ordering", status: "down", checks: { postgres: "down", rabbitmq: "down" } });
  } finally {
    await app.close();
  }
});
