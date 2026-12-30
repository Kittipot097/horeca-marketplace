import { expect, it } from "vitest";
import { statementName } from "./prepared-client.js";

it("names a statement by its text, within the length Postgres keeps", () => {
  expect(statementName("select $1")).toBe(statementName("select $1"));
  expect(statementName("select $1")).not.toBe(statementName("select $2"));
  expect(statementName("select $1".repeat(500)).length).toBeLessThanOrEqual(63);
});
