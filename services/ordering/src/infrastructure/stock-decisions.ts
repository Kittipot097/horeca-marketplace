import type { EventFor } from "@horeca/contracts";
import { MessageBus, PermanentError } from "@horeca/service-kit";
import { Inject, Injectable, type OnApplicationBootstrap } from "@nestjs/common";
import { Orders } from "./orders.js";

/** Records the catalog's answer on the part of the order it belongs to. */
@Injectable()
export class StockDecisions implements OnApplicationBootstrap {
  constructor(
    @Inject(Orders) private readonly orders: Orders,
    @Inject(MessageBus) private readonly bus: MessageBus,
  ) {}

  onApplicationBootstrap() {
    this.bus.subscribe("ordering.stock-decisions", (event) => this.record(event));
  }

  async record(event: EventFor<"ordering.stock-decisions">): Promise<void> {
    const result = await this.orders.decide(
      event.sellerOrderId,
      event.type === "StockReserved" ? { status: "confirmed" } : { status: "rejected", shortages: event.shortages },
    );
    // Neither can be fixed by trying again, so a person should look at the message.
    if (!result) throw new PermanentError(`No order part ${event.sellerOrderId}`);
    if (result.kind === "conflict") throw new PermanentError(`${event.type} for a part that is already ${result.current}`);
  }
}
