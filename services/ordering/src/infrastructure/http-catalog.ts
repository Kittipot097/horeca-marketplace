import { Logger } from "@nestjs/common";
import { type Quote, quote } from "@horeca/contracts";
import { type Catalog, CatalogUnavailable } from "../application/place-order.js";
import type { CartItem } from "../domain/cart.js";

/** The buyer is waiting, so give up quickly. The same button press can safely be retried. */
const TIMEOUT_MS = 2000;

export class HttpCatalog implements Catalog {
  private readonly logger = new Logger(HttpCatalog.name);

  constructor(private readonly baseUrl: string) {}

  async quote(items: readonly CartItem[]): Promise<Quote> {
    try {
      const response = await fetch(new URL("/quotes", this.baseUrl), {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ items }),
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return quote.parse(await response.json());
    } catch (error) {
      // `fetch failed` says nothing by itself; the reason is in its cause.
      const cause = error instanceof Error && error.cause ? ` (${String(error.cause)})` : "";
      this.logger.warn(`No usable answer from the catalog: ${String(error)}${cause}`);
      throw new CatalogUnavailable("No usable answer from the catalog", { cause: error });
    }
  }
}
