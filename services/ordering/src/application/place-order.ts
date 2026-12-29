import { createHash, randomUUID } from "node:crypto";
import type { ItemProblem, Order, PlaceOrder, Quote } from "@horeca/contracts";
import { type CartItem, mergeItems, type SellerPart, splitBySeller } from "../domain/cart.js";

/** What this use case needs from the outside. The adapters live in `infrastructure/`. */
export interface Catalog {
  /** Rejects with `CatalogUnavailable` when no answer arrives in time. */
  quote(items: readonly CartItem[]): Promise<Quote>;
}

export interface NewOrder {
  id: string;
  buyerName: string;
  idempotencyKey: string;
  requestHash: string;
  parts: (SellerPart & { id: string })[];
}

export interface OrderStore {
  findByKey(idempotencyKey: string): Promise<{ order: Order; requestHash: string } | undefined>;
  /** Saves the order and announces its parts in one transaction. False when the key is already used. */
  insert(order: NewOrder): Promise<boolean>;
}

export class CatalogUnavailable extends Error {}

export type PlaceOrderResult =
  | { kind: "placed"; order: Order }
  | { kind: "repeated"; order: Order }
  | { kind: "key_reused" }
  | { kind: "cart_rejected"; problems: ItemProblem[] };

export async function placeOrder(
  { catalog, orders }: { catalog: Catalog; orders: OrderStore },
  idempotencyKey: string,
  { buyerName, items }: PlaceOrder,
): Promise<PlaceOrderResult> {
  const merged = mergeItems(items);
  const requestHash = createHash("sha256").update(JSON.stringify([buyerName, merged])).digest("hex");

  const earlier = async (): Promise<PlaceOrderResult | undefined> => {
    const found = await orders.findByKey(idempotencyKey);
    if (!found) return undefined;
    return found.requestHash === requestHash ? { kind: "repeated", order: found.order } : { kind: "key_reused" };
  };

  // Checked before asking the catalog, so a retry gets its answer even while the catalog is down.
  const repeated = await earlier();
  if (repeated) return repeated;

  const { lines, problems } = await catalog.quote(merged);
  if (problems.length > 0) return { kind: "cart_rejected", problems };

  const parts = splitBySeller(lines).map((part) => ({ id: randomUUID(), ...part }));
  const inserted = await orders.insert({ id: randomUUID(), buyerName, idempotencyKey, requestHash, parts });

  // When not inserted, a second click arrived at the same moment and won. Its order is the answer.
  const saved = await earlier();
  if (!saved) throw new Error("The order was saved but cannot be read back");
  return inserted && saved.kind === "repeated" ? { kind: "placed", order: saved.order } : saved;
}
