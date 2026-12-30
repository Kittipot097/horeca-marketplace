import { randomUUID } from "node:crypto";
import { type DomainEvent, domainEvent, type Product } from "@horeca/contracts";
import { eventually } from "@horeca/testing";
import type { INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { type Channel, type ChannelModel, connect } from "amqplib";
import pg from "pg";
import { afterAll, beforeAll, expect, inject, it } from "vitest";
import { CatalogModule } from "../src/app.module.js";

const SELLER = "00000000-0000-4000-8000-000000000001";
const env = { PORT: 0, DATABASE_URL: inject("databaseUrl"), RABBITMQ_URL: inject("rabbitmqUrl") };

let apps: INestApplication[];
let url: string;
let database: pg.Pool;
let connection: ChannelModel;
let channel: Channel;
const replies: DomainEvent[] = [];

beforeAll(async () => {
  database = new pg.Pool({ connectionString: env.DATABASE_URL });
  // Two instances, as in a rolling deploy: they share the migrations, the queue and the stock.
  apps = await Promise.all(
    [1, 2].map(async () => {
      const app = await NestFactory.create(CatalogModule.forEnv(env, 3), { logger: false });
      await app.listen(0, "127.0.0.1");
      return app;
    }),
  );
  url = await (apps[0] as INestApplication).getUrl();
  await eventually(async () => ((await fetch(`${url}/health/ready`)).ok ? true : undefined));

  connection = await connect(env.RABBITMQ_URL);
  channel = await connection.createChannel();
  await channel.consume("ordering.stock-decisions", (message) => {
    if (message) replies.push(domainEvent.parse(JSON.parse(message.content.toString())));
  }, { noAck: true });
});

afterAll(async () => {
  await connection?.close();
  await Promise.all((apps ?? []).map((app) => app.close()));
  await database?.end();
});

async function addProduct(stock: number): Promise<Product> {
  const response = await fetch(`${url}/products`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ sellerId: SELLER, name: "Test rice", unit: "bag", stock, tiers: [{ minQuantity: 1, unitPrice: 100 }] }),
  });
  expect(response.status).toBe(201);
  return response.json() as Promise<Product>;
}

const stockOf = async (productId: string) =>
  (await database.query<{ stock: number }>("select stock from products where id = $1", [productId])).rows[0]?.stock;

const send = (body: unknown, type = "SellerOrderPlaced") =>
  channel.publish("horeca.events", type, Buffer.from(typeof body === "string" ? body : JSON.stringify(body)));

const request = (productId: string, quantity: number, sellerOrderId: string = randomUUID()) => ({
  type: "SellerOrderPlaced",
  sellerOrderId,
  lines: [{ productId, quantity }],
});

const repliesTo = (ids: string[]) => replies.filter((reply) => ids.includes(reply.sellerOrderId));

it("sells 50 units to 50 of 200 simultaneous buyers, never more", async () => {
  const { id } = await addProduct(50);
  const requests = Array.from({ length: 200 }, () => request(id, 1));
  for (const body of requests) send(body);

  const ids = requests.map((body) => body.sellerOrderId);
  const answers = await eventually(async () => (repliesTo(ids).length >= 200 ? repliesTo(ids) : undefined));

  expect(answers).toHaveLength(200);
  expect(answers.filter((answer) => answer.type === "StockReserved")).toHaveLength(50);
  expect(await stockOf(id)).toBe(0);
});

it("takes stock once and answers once when the same event is delivered five times", async () => {
  const { id } = await addProduct(10);
  const body = request(id, 4);
  for (let copy = 0; copy < 5; copy += 1) send(body);
  // A later request proves the copies were worked through before looking at the result.
  const after = request(id, 1);
  await eventually(async () => (repliesTo([body.sellerOrderId]).length > 0 ? true : undefined));
  send(after);
  await eventually(async () => (repliesTo([after.sellerOrderId]).length > 0 ? true : undefined));

  expect(await stockOf(id)).toBe(5);
  expect(repliesTo([body.sellerOrderId])).toEqual([{ type: "StockReserved", sellerOrderId: body.sellerOrderId }]);
});

it("leaves the stock alone when it rejects, and says what is missing", async () => {
  const { id } = await addProduct(3);
  const body = request(id, 4);
  send(body);
  const [answer] = await eventually(async () => {
    const found = repliesTo([body.sellerOrderId]);
    return found.length > 0 ? found : undefined;
  });
  expect(answer).toEqual({
    type: "StockRejected",
    sellerOrderId: body.sellerOrderId,
    shortages: [{ productId: id, requested: 4, available: 3 }],
  });
  expect(await stockOf(id)).toBe(3);
});

const deadMessage = () =>
  eventually(async () => {
    const message = await channel.get("catalog.stock-requests.dead", { noAck: true });
    return message ? message.content.toString() : undefined;
  });

it("sets an unreadable message aside and keeps working", async () => {
  send("not json");
  expect(await deadMessage()).toBe("not json");

  const { id } = await addProduct(1);
  const body = request(id, 1);
  send(body);
  await eventually(async () => (repliesTo([body.sellerOrderId]).length > 0 ? true : undefined));
});

it("retries a message that keeps failing a limited number of times, then sets it aside", async () => {
  // Makes the database refuse this one request on every attempt.
  const { id } = await addProduct(1);
  await database.query("alter table reservations add constraint broken check (seller_order_id <> '00000000-0000-4000-8000-0000000000ff')");
  const body = request(id, 1, "00000000-0000-4000-8000-0000000000ff");
  const started = Date.now();
  send(body);
  expect(JSON.parse(await deadMessage())).toEqual(body);
  // Three attempts with 0.1 s and 0.2 s between them.
  expect(Date.now() - started).toBeGreaterThanOrEqual(300);
  expect(await stockOf(id)).toBe(1);
});

const RICE = "00000000-0000-4000-8000-000000000101";

it("puts the demo data back once a day, and limits writes, when the demo settings are on", async () => {
  const visitorProduct = await addProduct(5);
  await database.query("update products set stock = 0 where id = $1", [RICE]);
  const start = async () => {
    const app = await NestFactory.create(CatalogModule.forEnv({ ...env, DEMO_RESET: true, WRITES_PER_MINUTE: 1 }), { logger: false });
    await app.listen(0, "127.0.0.1");
    return app;
  };

  await (await start()).close();
  expect(await stockOf(RICE)).toBe(0); // the last reset is not a day old yet

  await database.query("update demo_reset set last_at = now() - interval '25 hours'");
  const app = await start();
  apps.push(app);
  expect(await stockOf(RICE)).toBe(400);
  expect(await stockOf(visitorProduct.id)).toBeUndefined();

  const restock = async () =>
    fetch(`${await app.getUrl()}/products/${RICE}/restock`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ quantity: 1 }),
    });
  expect((await restock()).status).toBe(200);
  const refused = await restock();
  expect(refused.status).toBe(429);
  expect(Number(refused.headers.get("retry-after"))).toBeGreaterThan(0);
  expect(await stockOf(RICE)).toBe(401);
});
