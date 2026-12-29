import type { Migration } from "@horeca/service-kit";

const seller = (n: number) => `00000000-0000-4000-8000-00000000000${n}`;
const product = (n: number) => `00000000-0000-4000-8000-0000000001${String(n).padStart(2, "0")}`;

const demoProducts = `
    ('${product(1)}', '${seller(1)}', 'Jasmine rice', '5 kg bag', 400,
      '[{"minQuantity":1,"unitPrice":18000},{"minQuantity":10,"unitPrice":16500},{"minQuantity":50,"unitPrice":15000}]'),
    ('${product(2)}', '${seller(1)}', 'Sticky rice', '5 kg bag', 120,
      '[{"minQuantity":1,"unitPrice":21000},{"minQuantity":10,"unitPrice":19500}]'),
    ('${product(3)}', '${seller(1)}', 'All-purpose flour', '1 kg pack', 300,
      '[{"minQuantity":10,"unitPrice":3800},{"minQuantity":50,"unitPrice":3400}]'),
    ('${product(4)}', '${seller(2)}', 'Holy basil', '500 g bunch', 60,
      '[{"minQuantity":1,"unitPrice":4500},{"minQuantity":20,"unitPrice":3900}]'),
    ('${product(5)}', '${seller(2)}', 'Bird''s eye chilli', '1 kg pack', 40,
      '[{"minQuantity":1,"unitPrice":12000},{"minQuantity":10,"unitPrice":10500}]'),
    ('${product(6)}', '${seller(2)}', 'Free-range eggs', 'tray of 30', 8,
      '[{"minQuantity":1,"unitPrice":15500},{"minQuantity":5,"unitPrice":14800}]'),
    ('${product(7)}', '${seller(3)}', 'Fish sauce', 'case of 12', 90,
      '[{"minQuantity":1,"unitPrice":42000},{"minQuantity":6,"unitPrice":39000}]'),
    ('${product(8)}', '${seller(3)}', 'Rice bran oil', 'case of 12', 75,
      '[{"minQuantity":1,"unitPrice":69000},{"minQuantity":6,"unitPrice":66000},{"minQuantity":24,"unitPrice":63000}]')`;

export const migrations: readonly Migration[] = [
  {
    id: "001-catalog",
    sql: `
      create table sellers (id uuid primary key, name text not null);
      create table products (
        id uuid primary key,
        seller_id uuid not null references sellers,
        name text not null,
        unit text not null,
        -- The last guard against overselling, whatever the code above it does.
        stock integer not null check (stock >= 0),
        -- Always read and written together with the product, so it is not a table of its own.
        tiers jsonb not null
      );
      create index products_seller on products (seller_id);
      -- One row per answered request. The primary key is what makes a repeated event harmless.
      create table reservations (
        seller_order_id uuid primary key,
        outcome text not null check (outcome in ('reserved', 'rejected')),
        decided_at timestamptz not null default now()
      );
    `,
  },
  {
    id: "002-demo-data",
    sql: `
      insert into sellers (id, name) values
        ('${seller(1)}', 'Golden Grain Trading'),
        ('${seller(2)}', 'Riverside Farm'),
        ('${seller(3)}', 'Siam Pantry Supply');
      insert into products (id, seller_id, name, unit, stock, tiers) values ${demoProducts};
    `,
  },
];

/** Undoes what visitors did: their products go, and the demo products get their stock and prices back. */
export const demoReset = `
  delete from products where id::text not like '00000000-0000-4000-8000-0000000001%';
  insert into products (id, seller_id, name, unit, stock, tiers) values ${demoProducts}
  on conflict (id) do update set stock = excluded.stock, tiers = excluded.tiers;
  delete from reservations where decided_at < now() - interval '1 day';
`;
