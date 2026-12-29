import { z } from "zod";
import { cartItem, id, shortage } from "./common.js";

/** Facts one service announces to the other. A breaking change needs a new type, not an edited one. */
export const domainEvent = z.discriminatedUnion("type", [
  z.object({ type: z.literal("SellerOrderPlaced"), sellerOrderId: id, lines: z.array(cartItem).min(1) }),
  z.object({ type: z.literal("StockReserved"), sellerOrderId: id }),
  z.object({ type: z.literal("StockRejected"), sellerOrderId: id, shortages: z.array(shortage).min(1) }),
]);
export type DomainEvent = z.infer<typeof domainEvent>;
export type EventOf<Type extends DomainEvent["type"]> = Extract<DomainEvent, { type: Type }>;

/**
 * Which queue receives which events. Both services declare all queues when they connect, so an
 * event is kept even if the service that needs it has never been started.
 */
export const subscriptions = {
  "catalog.stock-requests": ["SellerOrderPlaced"],
  "ordering.stock-decisions": ["StockReserved", "StockRejected"],
} as const satisfies Record<string, readonly DomainEvent["type"][]>;
export type QueueName = keyof typeof subscriptions;
export type EventFor<Queue extends QueueName> = EventOf<(typeof subscriptions)[Queue][number]>;
