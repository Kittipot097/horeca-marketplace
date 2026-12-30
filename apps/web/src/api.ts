import {
  healthReport,
  type ItemProblem,
  itemProblem,
  order,
  type Order,
  type PlaceOrder,
  problem,
  product,
  type Product,
  quote,
  type Quote,
  seller,
  sellerOrder,
} from "@horeca/contracts";
import { z } from "zod";

/** `code` is the service's own reason, or `unreachable` when no service answered. */
export class ApiError extends Error {
  constructor(
    readonly code: string,
    message: string,
    readonly problems: ItemProblem[] = [],
  ) {
    super(message);
  }
}

const failure = problem.extend({ problems: z.array(itemProblem).optional() });

async function call<Output>(schema: z.ZodType<Output>, path: string, init?: RequestInit): Promise<Output> {
  const unreachable = () => new ApiError("unreachable", "The marketplace cannot be reached. Check your connection and try again.");
  let status: number;
  let body: unknown;
  try {
    const response = await fetch(`/api${path}`, init);
    status = response.status;
    body = await response.json();
  } catch {
    throw unreachable();
  }
  if (status < 400) return schema.parse(body);
  const known = failure.safeParse(body);
  if (!known.success) throw unreachable();
  throw new ApiError(known.data.code, known.data.message, known.data.problems);
}

const post = (body: unknown, headers: Record<string, string> = {}): RequestInit => ({
  method: "POST",
  headers: { "content-type": "application/json", ...headers },
  body: JSON.stringify(body),
});

export const api = {
  /** Fails until both services can do their work. Both are asked at the same time. */
  awake: () => Promise.all([call(healthReport, "/catalog/health/ready"), call(healthReport, "/ordering/health/ready")]),
  products: () => call(z.array(product), "/catalog/products"),
  sellers: () => call(z.array(seller), "/catalog/sellers"),
  restock: (productId: string, quantity: number): Promise<Product> =>
    call(product, `/catalog/products/${productId}/restock`, post({ quantity })),
  quote: (items: PlaceOrder["items"]): Promise<Quote> => call(quote, "/catalog/quotes", post({ items })),
  placeOrder: (key: string, body: PlaceOrder): Promise<Order> => call(order, "/ordering/orders", post(body, { "idempotency-key": key })),
  order: (id: string) => call(order, `/ordering/orders/${encodeURIComponent(id)}`),
  orders: () => call(z.array(order), "/ordering/orders"),
  sellerOrders: (sellerId: string) => call(z.array(sellerOrder), `/ordering/sellers/${sellerId}/orders`),
};
