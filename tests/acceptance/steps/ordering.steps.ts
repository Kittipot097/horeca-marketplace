import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { type DataTable, Given, setWorldConstructor, Then, When, World } from "@cucumber/cucumber";
import { order as orderSchema, type Order, product as productSchema, type Product, seller as sellerSchema } from "@horeca/contracts";

/** The tests see the system as a browser does: only through the web server. */
const BASE = process.env["BASE_URL"] ?? "http://localhost:4300";

class Marketplace extends World {
  readonly products = new Map<string, Product>();
  request: { key: string; body: string } | undefined;
  answers: { status: number; body: unknown }[] = [];

  product(name: string): Product {
    const found = this.products.get(name);
    assert.ok(found, `The scenario has no product "${name}"`);
    return found;
  }

  async send() {
    assert.ok(this.request);
    const response = await fetch(`${BASE}/api/ordering/orders`, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": this.request.key },
      body: this.request.body,
    });
    this.answers.push({ status: response.status, body: await response.json() });
  }

  async placeOrder(items: { name: string; quantity: number }[]) {
    const lines = items.map(({ name, quantity }) => ({ productId: this.product(name).id, quantity }));
    this.request = { key: randomUUID(), body: JSON.stringify({ buyerName: "Acceptance test", items: lines }) };
    await this.send();
  }

  async currentOrder(): Promise<Order> {
    const { id } = orderSchema.parse(this.answers[0]?.body);
    return orderSchema.parse(await get(`/api/ordering/orders/${id}`));
  }
}
setWorldConstructor(Marketplace);

async function get(path: string): Promise<unknown> {
  const response = await fetch(BASE + path);
  assert.equal(response.status, 200, `GET ${path}`);
  return response.json();
}

Given("{string} sells {string} with {int} in stock:", async function (this: Marketplace, sellerName: string, name: string, stock: number, table: DataTable) {
  const seller = sellerSchema.array().parse(await get("/api/catalog/sellers")).find((candidate) => candidate.name === sellerName);
  assert.ok(seller, `No seller "${sellerName}"`);
  const tiers = table.hashes().map((row) => ({ minQuantity: Number(row["from"]), unitPrice: Number(row["baht each"]) * 100 }));
  const response = await fetch(`${BASE}/api/catalog/products`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sellerId: seller.id, name: `Test ${name}`, unit: "unit", stock, tiers }),
  });
  assert.equal(response.status, 201);
  this.products.set(name, productSchema.parse(await response.json()));
});

When("the buyer orders {int} {string}", function (this: Marketplace, quantity: number, name: string) {
  return this.placeOrder([{ name, quantity }]);
});

When("the buyer orders {int} {string} and {int} {string}", function (this: Marketplace, q1: number, n1: string, q2: number, n2: string) {
  return this.placeOrder([
    { name: n1, quantity: q1 },
    { name: n2, quantity: q2 },
  ]);
});

When("the same request is sent again", function (this: Marketplace) {
  return this.send();
});

Then("the order becomes {string}", async function (this: Marketplace, status: string) {
  const deadline = Date.now() + 4000;
  let order = await this.currentOrder();
  while (order.status === "pending" && Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 100));
    order = await this.currentOrder();
  }
  assert.equal(order.status, status);
});

Then("the part from {string} is {string}", async function (this: Marketplace, sellerName: string, status: string) {
  const part = (await this.currentOrder()).parts.find((candidate) => candidate.sellerName === sellerName);
  assert.equal(part?.status, status);
});

Then("the buyer owes {int} baht", async function (this: Marketplace, baht: number) {
  assert.equal((await this.currentOrder()).total, baht * 100);
});

Then("{int} {string} are left in stock", async function (this: Marketplace, stock: number, name: string) {
  const { id } = this.product(name);
  const products = productSchema.array().parse(await get("/api/catalog/products"));
  assert.equal(products.find((product) => product.id === id)?.stock, stock);
});

Then("both answers are the same order", function (this: Marketplace) {
  const [first, second] = this.answers.map(({ status, body }) => ({ status, id: orderSchema.parse(body).id }));
  assert.deepEqual([first?.status, second?.status], [201, 200]);
  assert.equal(second?.id, first?.id);
});

Then("the order is refused because the minimum for {string} is {int}", function (this: Marketplace, name: string, minimum: number) {
  const [answer] = this.answers;
  assert.equal(answer?.status, 422);
  assert.deepEqual((answer.body as { problems: unknown }).problems, [{ productId: this.product(name).id, reason: "below_minimum", minimum }]);
});
