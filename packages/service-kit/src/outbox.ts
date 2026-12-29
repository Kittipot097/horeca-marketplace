import type { DomainEvent } from "@horeca/contracts";
import type pg from "pg";
import { type Migration, withTransaction } from "./database.js";

export const outboxMigration: Migration = {
  id: "000-outbox",
  sql: `
    create table outbox (
      position bigint generated always as identity primary key,
      event jsonb not null,
      created_at timestamptz not null default now(),
      published_at timestamptz
    );
    create index outbox_unpublished on outbox (position) where published_at is null;
  `,
};

/**
 * Save an event in the same transaction as the change it announces. Publishing directly could
 * announce a change that rolls back, or commit a change and crash before announcing it.
 */
export async function enqueue(client: pg.PoolClient, event: DomainEvent): Promise<void> {
  await client.query("insert into outbox (event) values ($1)", [event]);
}

const BATCH = 100;

/**
 * Publishes one batch and returns its size. If it crashes after publishing but before the commit,
 * the batch goes out again, so consumers must accept repeated events.
 */
export async function drainOutbox(pool: pg.Pool, publish: (event: DomainEvent) => Promise<void>): Promise<{ full: boolean }> {
  return withTransaction(pool, async (client) => {
    const { rows } = await client.query<{ position: string; event: DomainEvent }>(
      "select position, event from outbox where published_at is null order by position limit $1 for update skip locked",
      [BATCH],
    );
    if (rows.length > 0) {
      await Promise.all(rows.map((row) => publish(row.event)));
      await client.query("update outbox set published_at = now() where position = any($1::bigint[])", [rows.map((row) => row.position)]);
    }
    return { full: rows.length === BATCH };
  });
}
