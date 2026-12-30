import type pg from "pg";
import { type Migration, withTransaction } from "./database.js";

export const demoResetMigration: Migration = {
  id: "000-demo-reset",
  sql: `
    create table demo_reset (last_at timestamptz not null);
    insert into demo_reset values (now());
  `,
};

/**
 * Runs `sql` when the last reset is a day old. It is checked while the service runs instead of by a
 * scheduler, because a free host that is asleep has nobody to call it. The updated row makes
 * instances take turns, and the second one then finds nothing to do.
 */
export async function resetDemo(pool: pg.Pool, sql: string): Promise<boolean> {
  return withTransaction(pool, async (client) => {
    const due = await client.query("update demo_reset set last_at = now() where last_at < now() - interval '1 day'");
    if (due.rowCount === 0) return false;
    await client.query(sql);
    await client.query("delete from outbox where published_at < now() - interval '1 day'");
    return true;
  });
}
