import { id, type Order, placeOrder as placeOrderBody, type PlaceOrder, type SellerOrder } from "@horeca/contracts";
import { ProblemException, Valid, WriteLimit } from "@horeca/service-kit";
import { Body, Controller, Get, Headers, Inject, Param, Post, Res, UseGuards } from "@nestjs/common";
import { type Catalog, CatalogUnavailable, placeOrder } from "./application/place-order.js";
import { Orders } from "./infrastructure/orders.js";

export const CATALOG = Symbol("CATALOG");
const LIST_LIMIT = 50;

@Controller()
export class OrderingController {
  constructor(
    @Inject(Orders) private readonly orders: Orders,
    @Inject(CATALOG) private readonly catalog: Catalog,
  ) {}

  /** 201 for a new order, 200 when the key shows this is a retry of one that already exists. */
  @Post("orders")
  @UseGuards(WriteLimit)
  async place(
    @Headers("idempotency-key") key: string | undefined,
    @Body(new Valid(placeOrderBody)) body: PlaceOrder,
    @Res({ passthrough: true }) response: { status(code: number): unknown },
  ): Promise<Order> {
    const parsedKey = id.safeParse(key);
    if (!parsedKey.success) throw new ProblemException(400, "invalid_request", "The Idempotency-Key header must be a UUID");

    const result = await placeOrder({ catalog: this.catalog, orders: this.orders }, parsedKey.data, body).catch((error: unknown) => {
      if (error instanceof CatalogUnavailable) {
        throw new ProblemException(503, "catalog_unavailable", "Prices cannot be checked right now. Nothing was ordered.");
      }
      throw error;
    });

    switch (result.kind) {
      case "placed":
        return result.order;
      case "repeated":
        response.status(200);
        return result.order;
      case "key_reused":
        throw new ProblemException(409, "idempotency_key_reused", "This key was already used for a different order");
      case "cart_rejected":
        throw new ProblemException(422, "cart_rejected", "Some items cannot be ordered", { problems: result.problems });
    }
  }

  @Get("orders")
  recent(): Promise<Order[]> {
    return this.orders.recent(LIST_LIMIT);
  }

  @Get("orders/:id")
  async find(@Param("id", new Valid(id)) orderId: string): Promise<Order> {
    const order = await this.orders.find(orderId);
    if (!order) throw new ProblemException(404, "not_found", "There is no order with this id");
    return order;
  }

  @Get("sellers/:id/orders")
  forSeller(@Param("id", new Valid(id)) sellerId: string): Promise<SellerOrder[]> {
    return this.orders.forSeller(sellerId, LIST_LIMIT);
  }
}
