import type { Migration } from "@horeca/service-kit";

export const migrations: readonly Migration[] = [
  {
    id: "001-orders",
    sql: `
      create table orders (
        id uuid primary key,
        buyer_name text not null,
        placed_at timestamptz not null default now(),
        idempotency_key uuid not null unique,
        request_hash text not null
      );
      create index orders_recent on orders (placed_at desc);
      create table order_parts (
        id uuid primary key,
        order_id uuid not null references orders,
        position integer not null,
        seller_id uuid not null,
        -- Names and prices are copied, so an order keeps saying what was agreed when it was placed.
        seller_name text not null,
        lines jsonb not null,
        status text not null default 'pending' check (status in ('pending', 'confirmed', 'rejected')),
        shortages jsonb not null default '[]',
        unique (order_id, position)
      );
      create index order_parts_seller on order_parts (seller_id);
    `,
  },
];

/** Clears orders after a day. An undecided one stays, because its answer may still be on the way. */
export const demoReset = `
  delete from order_parts where order_id in (
    select o.id from orders o where o.placed_at < now() - interval '1 day'
    and not exists (select from order_parts p where p.order_id = o.id and p.status = 'pending')
  );
  delete from orders o where o.placed_at < now() - interval '1 day'
    and not exists (select from order_parts p where p.order_id = o.id);
`;
