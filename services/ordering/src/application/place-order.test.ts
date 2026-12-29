import type { Order, Quote } from "@horeca/contracts";
import { describe, expect, it, vi } from "vitest";
import { CatalogUnavailable, type NewOrder, type OrderStore, placeOrder } from "./place-order.js";

const request = { buyerName: "Baan Suan Kitchen", items: [{ productId: "rice", quantity: 6 }, { productId: "rice", quantity: 6 }] };
const quote: Quote = {
  lines: [{ productId: "rice", productName: "Rice", sellerId: "grain", sellerName: "Grain", quantity: 12, unitPrice: 16_500 }],
  problems: [],
};

class InMemoryOrders implements OrderStore {
  readonly saved: NewOrder[] = [];

  async findByKey(key: string) {
    const found = this.saved.find((order) => order.idempotencyKey === key);
    return found && { requestHash: found.requestHash, order: { id: found.id } as Order };
  }

  async insert(order: NewOrder) {
    if (this.saved.some((other) => other.idempotencyKey === order.idempotencyKey)) return false;
    this.saved.push(order);
    return true;
  }
}

function setup() {
  const orders = new InMemoryOrders();
  const catalog = { quote: vi.fn(async () => quote) };
  return { orders, catalog };
}

describe("placeOrder", () => {
  it("asks for the price of the merged quantity", async () => {
    const deps = setup();
    expect((await placeOrder(deps, "key-1", request)).kind).toBe("placed");
    expect(deps.catalog.quote).toHaveBeenCalledWith([{ productId: "rice", quantity: 12 }]);
  });

  it("returns the first order for a retry, even while the catalog is down", async () => {
    const deps = setup();
    await placeOrder(deps, "key-1", request);
    deps.catalog.quote.mockRejectedValue(new CatalogUnavailable());
    expect((await placeOrder(deps, "key-1", request)).kind).toBe("repeated");
    expect(deps.orders.saved).toHaveLength(1);
  });

  it("saves one order when the same request arrives twice at the same moment", async () => {
    const deps = setup();
    const results = await Promise.all([placeOrder(deps, "key-1", request), placeOrder(deps, "key-1", request)]);
    expect(results.map((result) => result.kind).sort()).toEqual(["placed", "repeated"]);
    expect(deps.orders.saved).toHaveLength(1);
  });

  it("refuses a key that was used for a different cart", async () => {
    const deps = setup();
    await placeOrder(deps, "key-1", request);
    const other = { ...request, items: [{ productId: "rice", quantity: 1 }] };
    expect((await placeOrder(deps, "key-1", other)).kind).toBe("key_reused");
  });

  it("saves nothing when part of the cart cannot be priced", async () => {
    const deps = setup();
    const problems = [{ productId: "flour", reason: "below_minimum" as const, minimum: 10 }];
    deps.catalog.quote.mockResolvedValue({ ...quote, problems });
    expect(await placeOrder(deps, "key-1", request)).toEqual({ kind: "cart_rejected", problems });
    expect(deps.orders.saved).toHaveLength(0);
  });
});
