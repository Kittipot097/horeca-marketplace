import { expect, it } from "vitest";
import { parseServiceEnv } from "./env.js";

const valid = { PORT: "4301", DATABASE_URL: "postgres://u:p@localhost/db", RABBITMQ_URL: "amqp://localhost" };

it("reads the port as a number", () => {
  expect(parseServiceEnv(valid).PORT).toBe(4301);
});

it("names every bad variable without leaking its value", () => {
  const bad = { ...valid, DATABASE_URL: "mysql://u:s3cret@localhost/db", RABBITMQ_URL: undefined };
  expect(() => parseServiceEnv(bad)).toThrow(/^Missing or invalid environment variables: DATABASE_URL, RABBITMQ_URL$/);
});
