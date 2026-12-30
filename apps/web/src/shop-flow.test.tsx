import type { Order, Product, Quote } from "@horeca/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { App } from "./App";
import { CartProvider } from "./cart";

const FLOUR = "00000000-0000-4000-8000-000000000103";
const GRAIN = "00000000-0000-4000-8000-000000000001";
const flour: Product = {
  id: FLOUR, sellerId: GRAIN, sellerName: "Golden Grain", name: "Flour", unit: "pack", stock: 30,
  tiers: [{ minQuantity: 10, unitPrice: 3800 }],
};
const line = { productId: FLOUR, productName: "Flour", sellerId: GRAIN, sellerName: "Golden Grain", quantity: 10, unitPrice: 3800 };
const order: Order = {
  id: "00000000-0000-4000-8000-0000000000aa", buyerName: "Baan Suan", placedAt: "2026-12-29T10:00:00.000Z", status: "confirmed", total: 38_000,
  parts: [{ id: "00000000-0000-4000-8000-0000000000bb", sellerId: GRAIN, sellerName: "Golden Grain", status: "confirmed", total: 38_000, shortages: [], lines: [line] }],
};

type Handler = (body: { items: { quantity: number }[] }, headers: Record<string, string>) => Response;
let handlers: Record<string, Handler>;

beforeEach(() => {
  localStorage.clear();
  handlers = {
    "/api/catalog/products": () => Response.json([flour]),
    "/api/catalog/quotes": ({ items }) => {
      const quote: Quote = (items[0]?.quantity ?? 0) < 10
        ? { lines: [], problems: [{ productId: FLOUR, reason: "below_minimum", minimum: 10 }] }
        : { lines: [line], problems: [] };
      return Response.json(quote);
    },
    [`/api/ordering/orders/${order.id}`]: () => Response.json(order),
  };
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const handler = handlers[url];
    if (!handler) throw new Error(`Unexpected request to ${url}`);
    return handler(JSON.parse(String(init?.body ?? "{}")), (init?.headers ?? {}) as Record<string, string>);
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function openCartWith(quantity: number) {
  localStorage.setItem("horeca.cart", JSON.stringify({ key: crypto.randomUUID(), quantities: { [FLOUR]: quantity } }));
  render(
    <QueryClientProvider client={new QueryClient({ defaultOptions: { queries: { retry: false } } })}>
      <CartProvider>
        <MemoryRouter initialEntries={["/cart"]}>
          <App />
        </MemoryRouter>
      </CartProvider>
    </QueryClientProvider>,
  );
}

it("offers to raise the quantity when it is below the seller's minimum", async () => {
  openCartWith(9);
  expect((await screen.findByRole<HTMLButtonElement>("button", { name: "Place order" })).disabled).toBe(true);
  fireEvent.click(await screen.findByRole("button", { name: "Change to 10" }));
  expect(await screen.findByRole("rowheader", { name: "Flour" })).toBeTruthy();
  expect(screen.getByRole<HTMLButtonElement>("button", { name: "Place order" }).disabled).toBe(false);
});

it("keeps the cart after a failed order and retries with the same key", async () => {
  const keys: (string | undefined)[] = [];
  handlers["/api/ordering/orders"] = (_, headers) => {
    keys.push(headers["idempotency-key"]);
    return keys.length === 1
      ? Response.json({ code: "catalog_unavailable", message: "Prices cannot be checked right now. Nothing was ordered." }, { status: 503 })
      : Response.json(order, { status: 201 });
  };
  openCartWith(10);
  fireEvent.change(await screen.findByLabelText("Restaurant name"), { target: { value: "Baan Suan" } });
  fireEvent.click(screen.getByRole("button", { name: "Place order" }));
  expect((await screen.findByRole("alert")).textContent).toContain("Nothing was ordered");

  fireEvent.click(screen.getByRole("button", { name: "Place order" }));
  expect(await screen.findByText("Every seller has set your items aside.")).toBeTruthy();
  expect(keys[0]).toBeDefined();
  expect(keys[1]).toBe(keys[0]);
  expect(screen.getByRole("link", { name: "Cart (0)" })).toBeTruthy();
});

it("explains the wait while the free servers wake up, then loads what had failed", async () => {
  const ready = (service: string) => () => Response.json({ service, status: "up", checks: {} });
  const quotes = handlers["/api/catalog/quotes"] as Handler;
  const asleep = () => new Response("Bad gateway", { status: 502 });
  Object.assign(handlers, { "/api/catalog/quotes": asleep, "/api/catalog/health/ready": asleep, "/api/ordering/health/ready": ready("ordering") });
  openCartWith(10);
  expect(await screen.findByText(/They are waking up/, {}, { timeout: 4000 })).toBeTruthy();

  Object.assign(handlers, { "/api/catalog/quotes": quotes, "/api/catalog/health/ready": ready("catalog") });
  expect(await screen.findByRole("rowheader", { name: "Flour" }, { timeout: 5000 })).toBeTruthy();
  await waitFor(() => expect(screen.queryByText(/They are waking up/)).toBeNull());
}, 10_000);
