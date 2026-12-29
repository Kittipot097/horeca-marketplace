import { z } from "zod";

export const id = z.uuid();
/** Money as a whole number of satang (1 baht = 100 satang). */
export const satang = z.int().min(0);
export const quantity = z.int().min(1).max(100_000);

export const cartItem = z.object({ productId: id, quantity });
export type CartItem = z.infer<typeof cartItem>;

export const shortage = z.object({ productId: id, requested: z.int(), available: z.int() });
export type Shortage = z.infer<typeof shortage>;

/** Body of every 4xx and 5xx answer the services give on purpose. */
export const problem = z.object({ code: z.string(), message: z.string() });
export type Problem = z.infer<typeof problem>;
