import { z } from "zod";
import { cartItem, id, quantity, satang } from "./common.js";

export const priceTier = z.object({ minQuantity: quantity, unitPrice: satang });

const tiers = z
  .tuple([priceTier], priceTier)
  .refine((list) => new Set(list.map((tier) => tier.minQuantity)).size === list.length, "Two tiers start at the same quantity");

export const seller = z.object({ id, name: z.string() });
export type Seller = z.infer<typeof seller>;

/** Body of `POST /products`. */
export const newProduct = z.object({
  sellerId: id,
  name: z.string().trim().min(1).max(100),
  unit: z.string().trim().min(1).max(30),
  stock: z.int().min(0).max(1_000_000),
  tiers,
});
export type NewProduct = z.infer<typeof newProduct>;

export const product = newProduct.extend({ id, sellerName: z.string() });
export type Product = z.infer<typeof product>;

/** Body of `POST /products/:id/restock`. */
export const restock = z.object({ quantity });

/** Body of `POST /quotes`. */
export const quoteRequest = z.object({ items: z.array(cartItem).min(1).max(100) });

export const quotedLine = z.object({
  productId: id,
  productName: z.string(),
  sellerId: id,
  sellerName: z.string(),
  quantity,
  unitPrice: satang,
});
export type QuotedLine = z.infer<typeof quotedLine>;

export const itemProblem = z.discriminatedUnion("reason", [
  z.object({ productId: id, reason: z.literal("unknown_product") }),
  z.object({ productId: id, reason: z.literal("below_minimum"), minimum: quantity }),
]);
export type ItemProblem = z.infer<typeof itemProblem>;

/** A quote prices what it can and lists what it cannot. Only a quote without problems can be ordered. */
export const quote = z.object({ lines: z.array(quotedLine), problems: z.array(itemProblem) });
export type Quote = z.infer<typeof quote>;
