-- 100,000 decided orders with two parts each, spread over the last 100 days.
insert into orders (id, buyer_name, placed_at, idempotency_key, request_hash)
select gen_random_uuid(), 'Past buyer ' || n, now() - n * interval '86 seconds', gen_random_uuid(), 'history'
from generate_series(1, 100000) n;

insert into order_parts (id, order_id, position, seller_id, seller_name, lines, status)
select gen_random_uuid(), o.id, p.position, ('00000000-0000-4000-8000-00000000000' || seller)::uuid, 'Seller ' || seller,
  '[{"productId":"00000000-0000-4000-8000-000000000101","productName":"Jasmine rice","quantity":2,"unitPrice":18000}]', 'confirmed'
from (select id, row_number() over () n from orders) o
cross join (values (0), (1)) p (position)
cross join lateral (select 1 + (o.n + p.position) % 3 as seller) s;

analyze;
