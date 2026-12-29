// Breaks parts of the local Docker stack on purpose and checks that orders still end up right.
// Usage: pnpm stack:up && node scripts/outage.mjs
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomUUID } from "node:crypto";

const base = "http://localhost:4300";
const compose = (...args) => execFileSync("docker", ["compose", ...args], { stdio: "pipe" });
const json = async (path, init) => {
  const response = await fetch(base + path, init);
  return { status: response.status, body: await response.json().catch(() => undefined) };
};
const post = (path, body, headers = {}) =>
  json(path, { method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

async function until(what, read, seconds = 60) {
  const deadline = Date.now() + seconds * 1000;
  while (Date.now() < deadline) {
    if (await read().catch(() => false)) return;
    await new Promise((resolve) => setTimeout(resolve, 250));
  }
  throw new Error(`Gave up waiting: ${what}`);
}
const ready = (service) => until(`${service} is ready`, async () => (await json(`/api/${service}/health/ready`)).status === 200);

const [seller] = (await json("/api/catalog/sellers")).body;
const product = (
  await post("/api/catalog/products", { sellerId: seller.id, name: "Outage test", unit: "unit", stock: 10, tiers: [{ minQuantity: 1, unitPrice: 100 }] })
).body;
const place = (key, quantity) =>
  post("/api/ordering/orders", { buyerName: "Outage test", items: [{ productId: product.id, quantity }] }, { "idempotency-key": key });
const statusOf = async (order) => (await json(`/api/ordering/orders/${order.id}`)).body.status;
const stock = async () => (await json("/api/catalog/products")).body.find(({ id }) => id === product.id).stock;

try {
  compose("stop", "rabbitmq");
  await until("catalog notices", async () => (await json("/api/catalog/health/ready")).status === 503);
  const waiting = await place(randomUUID(), 4);
  assert.equal(waiting.status, 201);
  assert.equal(await statusOf(waiting.body), "pending");
  console.log("ok    broker down: the order is accepted and waits");

  compose("stop", "catalog");
  const key = randomUUID();
  const refused = await place(key, 1);
  assert.deepEqual([refused.status, refused.body?.code], [503, "catalog_unavailable"]);
  console.log("ok    catalog down: a new order is refused with a clear reason");

  compose("start", "rabbitmq");
  await ready("ordering");
  assert.equal(await statusOf(waiting.body), "pending");
  compose("start", "catalog");
  await until("the waiting order is confirmed", async () => (await statusOf(waiting.body)) === "confirmed");
  // The queue is served a moment before the HTTP port opens.
  await ready("catalog");
  assert.equal(await stock(), 6);
  console.log("ok    both back: the waiting order is confirmed and stock is taken once");

  const retried = await place(key, 1);
  assert.equal(retried.status, 201);
  await until("the retried order is confirmed", async () => (await statusOf(retried.body)) === "confirmed");
  console.log("ok    the refused request can be sent again with the same key");

  compose("restart", "postgres");
  await Promise.all([ready("catalog"), ready("ordering")]);
  assert.equal(await statusOf(waiting.body), "confirmed");
  console.log("ok    database restarted: both services recover without a restart");
} finally {
  compose("up", "-d", "--wait");
}
