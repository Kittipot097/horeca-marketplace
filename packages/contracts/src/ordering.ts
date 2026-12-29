import { z } from "zod";
import { cartItem, id, quantity, satang, shortage } from "./common.js";

/** Body of `POST /orders`. The `Idempotency-Key` header makes a retry return the first order. */
export const placeOrder = z.object({
  buyerName: z.string().trim().min(1).max(100),
  items: z.array(cartItem).min(1).max(100),
});
export type PlaceOrder = z.infer<typeof placeOrder>;

export const orderLine = z.object({ productId: id, productName: z.string(), quantity, unitPrice: satang });
export type OrderLine = z.infer<typeof orderLine>;

export const partStatus = z.enum(["pending", "confirmed", "rejected"]);

/** One seller's share of an order. */
export const orderPart = z.object({
  id,
  sellerId: id,
  sellerName: z.string(),
  status: partStatus,
  lines: z.array(orderLine),
  total: satang,
  shortages: z.array(shortage),
});
export type OrderPart = z.infer<typeof orderPart>;

export const order = z.object({
  id,
  buyerName: z.string(),
  placedAt: z.iso.datetime(),
  status: z.enum(["pending", "confirmed", "partially_confirmed", "rejected"]),
  parts: z.array(orderPart),
  /** What the buyer owes: every part except the rejected ones. */
  total: satang,
});
export type Order = z.infer<typeof order>;

/** What a seller sees of an order: only its own part. */
export const sellerOrder = orderPart.extend({ orderId: id, buyerName: z.string(), placedAt: z.iso.datetime() });
export type SellerOrder = z.infer<typeof sellerOrder>;
