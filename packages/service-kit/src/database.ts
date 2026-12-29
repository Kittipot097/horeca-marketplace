import type pg from "pg";

export interface Migration {
  id: string;
  sql: string;
}

export async function withTransaction<Result>(pool: pg.Pool, run: (client: pg.PoolClient) => Promise<Result>): Promise<Result> {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query("begin");
    const result = await run(client);
    await client.query("commit");
    return result;
  } catch (error) {
    await client.query("rollback").catch((rollbackError: Error) => {
      broken = rollbackError;
    });
    throw error;
  } finally {
    // A connection that cannot roll back is thrown away instead of going back to the pool.
    client.release(broken);
  }
}

/** Runs each migration once, in order. The lock makes instances that start together take turns. */
export async function migrate(pool: pg.Pool, migrations: readonly Migration[]): Promise<void> {
  await withTransaction(pool, async (client) => {
    await client.query("select pg_advisory_xact_lock(4301)");
    await client.query("create table if not exists migrations (id text primary key, applied_at timestamptz not null default now())");
    const applied = await client.query<{ id: string }>("select id from migrations");
    const done = new Set(applied.rows.map((row) => row.id));
    for (const { id, sql } of migrations.filter((migration) => !done.has(migration.id))) {
      await client.query(sql);
      await client.query("insert into migrations (id) values ($1)", [id]);
    }
  });
}
