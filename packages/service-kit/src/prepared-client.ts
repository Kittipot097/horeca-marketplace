import { createHash } from "node:crypto";
import pg from "pg";

const names = new Map<string, string>();

/** The same text always gets the same name, and Postgres allows names of up to 63 bytes. */
export function statementName(text: string): string {
  let name = names.get(text);
  if (!name) {
    name = createHash("sha256").update(text).digest("hex").slice(0, 32);
    names.set(text, name);
  }
  return name;
}

/**
 * Names every statement that has parameters, so Postgres parses and plans it once per connection
 * instead of every time (ADR 0004). This needs statements with a fixed text: values always go in as
 * parameters, because text put together from values would add a new plan for every value.
 */
export class PreparedClient extends pg.Client {
  constructor(config?: string | pg.ClientConfig) {
    super(config);
    const send = this.query.bind(this) as (...args: unknown[]) => unknown;
    this.query = ((text: unknown, values?: unknown, ...rest: unknown[]) =>
      typeof text === "string" && Array.isArray(values)
        ? send({ name: statementName(text), text, values }, ...rest)
        : send(text, values, ...rest)) as typeof this.query;
  }
}
