import type { EventOf } from "@horeca/contracts";
import { DATABASE, enqueue, MessageBus, withTransaction } from "@horeca/service-kit";
import { Inject, Injectable, type OnApplicationBootstrap } from "@nestjs/common";
import type pg from "pg";
import { decideReservation } from "../domain/reservation.js";

/** Answers each `SellerOrderPlaced` exactly once, however often it is delivered. */
@Injectable()
export class StockRequests implements OnApplicationBootstrap {
  constructor(
    @Inject(DATABASE) private readonly database: pg.Pool,
    @Inject(MessageBus) private readonly bus: MessageBus,
  ) {}

  onApplicationBootstrap() {
    this.bus.subscribe("catalog.stock-requests", (event) => this.answer(event));
  }

  /** The decision, the new stock and the reply commit together or not at all. */
  async answer({ sellerOrderId, lines }: EventOf<"SellerOrderPlaced">): Promise<void> {
    await withTransaction(this.database, async (client) => {
      const ids = lines.map((line) => line.productId);
      // Locking in one fixed order means two requests for the same products cannot deadlock.
      const { rows } = await client.query<{ id: string; stock: number }>(
        "select id, stock from products where id = any($1::uuid[]) order by id for update",
        [ids],
      );
      const decision = decideReservation(lines, new Map(rows.map((row) => [row.id, row.stock])));

      const claimed = await client.query(
        "insert into reservations (seller_order_id, outcome) values ($1, $2) on conflict do nothing",
        [sellerOrderId, decision.outcome],
      );
      // Already answered: the first answer is in the outbox and the stock was already taken.
      if (claimed.rowCount === 0) return;

      if (decision.outcome === "rejected") {
        await enqueue(client, { type: "StockRejected", sellerOrderId, shortages: decision.shortages });
        return;
      }
      await client.query(
        `update products p set stock = p.stock - r.quantity
         from unnest($1::uuid[], $2::int[]) as r(id, quantity) where p.id = r.id`,
        [ids, lines.map((line) => line.quantity)],
      );
      await enqueue(client, { type: "StockReserved", sellerOrderId });
    });
  }
}
