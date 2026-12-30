import type { Order, OrderPart, SellerOrder, Shortage } from "@horeca/contracts";
import { DATABASE, enqueue, withTransaction } from "@horeca/service-kit";
import { Inject, Injectable } from "@nestjs/common";
import type pg from "pg";
import type { NewOrder, OrderStore } from "../application/place-order.js";
import { applyDecision, type DecisionResult, orderStatus, type PartState, type StockDecision } from "../domain/order-status.js";

interface PartRow extends Omit<OrderPart, "total"> {
  orderId: string;
  buyerName: string;
  placedAt: Date;
}

const PARTS = `
  select p.id, p.order_id as "orderId", o.buyer_name as "buyerName", o.placed_at as "placedAt",
    p.seller_id as "sellerId", p.seller_name as "sellerName", p.status, p.lines, p.shortages
  from order_parts p join orders o on o.id = p.order_id`;

const totalOf = (lines: OrderPart["lines"]) => lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);

const toPart = ({ id, sellerId, sellerName, status, lines, shortages }: PartRow): OrderPart => ({
  id,
  sellerId,
  sellerName,
  status,
  lines,
  shortages,
  total: totalOf(lines),
});

/** Groups rows that arrive sorted by order into orders. */
function toOrders(rows: readonly PartRow[]): Order[] {
  return [...Map.groupBy(rows, (row) => row.orderId)].flatMap(([id, group]) => {
    const [first] = group;
    if (!first) return [];
    const parts = group.map(toPart);
    return {
      id,
      buyerName: first.buyerName,
      placedAt: first.placedAt.toISOString(),
      status: orderStatus(parts.map((part) => part.status)),
      parts,
      total: parts.filter((part) => part.status !== "rejected").reduce((sum, part) => sum + part.total, 0),
    };
  });
}

@Injectable()
export class Orders implements OrderStore {
  constructor(@Inject(DATABASE) private readonly database: pg.Pool) {}

  async insert({ id, buyerName, idempotencyKey, requestHash, parts }: NewOrder): Promise<boolean> {
    return withTransaction(this.database, async (client) => {
      const inserted = await client.query(
        `insert into orders (id, buyer_name, idempotency_key, request_hash) values ($1, $2, $3, $4)
         on conflict (idempotency_key) do nothing`,
        [id, buyerName, idempotencyKey, requestHash],
      );
      if (inserted.rowCount === 0) return false;

      for (const [position, part] of parts.entries()) {
        const lines = part.lines.map(({ productId, productName, quantity, unitPrice }) => ({ productId, productName, quantity, unitPrice }));
        await client.query(
          "insert into order_parts (id, order_id, position, seller_id, seller_name, lines) values ($1, $2, $3, $4, $5, $6)",
          [part.id, id, position, part.sellerId, part.sellerName, JSON.stringify(lines)],
        );
        await enqueue(client, {
          type: "SellerOrderPlaced",
          sellerOrderId: part.id,
          lines: lines.map(({ productId, quantity }) => ({ productId, quantity })),
        });
      }
      return true;
    });
  }

  async findByKey(idempotencyKey: string) {
    const { rows } = await this.database.query<{ id: string; requestHash: string }>(
      `select id, request_hash as "requestHash" from orders where idempotency_key = $1`,
      [idempotencyKey],
    );
    const [found] = rows;
    const order = found && (await this.find(found.id));
    return order && { order, requestHash: found.requestHash };
  }

  async find(id: string): Promise<Order | undefined> {
    const { rows } = await this.database.query<PartRow>(`${PARTS} where p.order_id = $1 order by p.position`, [id]);
    return toOrders(rows)[0];
  }

  async recent(limit: number): Promise<Order[]> {
    const { rows } = await this.database.query<PartRow>(
      `${PARTS} where o.id in (select id from orders order by placed_at desc limit $1)
       order by o.placed_at desc, o.id, p.position`,
      [limit],
    );
    return toOrders(rows);
  }

  async forSeller(sellerId: string, limit: number): Promise<SellerOrder[]> {
    const { rows } = await this.database.query<PartRow>(
      `${PARTS} where p.seller_id = $1 order by o.placed_at desc, p.id limit $2`,
      [sellerId, limit],
    );
    return rows.map((row) => ({
      ...toPart(row),
      orderId: row.orderId,
      buyerName: row.buyerName,
      placedAt: row.placedAt.toISOString(),
    }));
  }

  /**
   * Returns undefined when there is no such part. Almost every answer is the first one for a pending
   * part, so that case is a single statement: reading first took four round trips per message, which
   * is what limited the whole service under load (ADR 0004). `status = 'pending'` makes two answers
   * at once safe, because the second finds nothing to change and is then judged by the domain rule.
   */
  async decide(partId: string, decision: StockDecision): Promise<DecisionResult | undefined> {
    const shortages = decision.status === "rejected" ? decision.shortages : [];
    const updated = await this.database.query(
      "update order_parts set status = $2, shortages = $3 where id = $1 and status = 'pending'",
      [partId, decision.status, JSON.stringify(shortages)],
    );
    if (updated.rowCount === 1) return { kind: "changed", state: decision };

    // A part that is no longer pending never changes again, so reading it without a lock is safe.
    const { rows } = await this.database.query<{ status: PartState["status"]; shortages: Shortage[] }>(
      "select status, shortages from order_parts where id = $1",
      [partId],
    );
    return rows[0] && applyDecision(rows[0], decision);
  }
}
