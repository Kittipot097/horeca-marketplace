import "reflect-metadata";
import type { DynamicModule } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";

export async function startService(module: DynamicModule, port: number) {
  const app = await NestFactory.create(module);
  // On SIGTERM, finish open requests and close connections before exiting.
  app.enableShutdownHooks();
  await app.listen(port);
}
