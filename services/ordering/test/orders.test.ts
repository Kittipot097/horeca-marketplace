import { randomUUID } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { type DomainEvent, domainEvent, type Order, type Quote } from "@horeca/contracts";
import { eventually } from "@horeca/testing";
import type { INestApplication } from "@nestjs/common";
import { NestFactory } from "@nestjs/core";
import { type Channel, type ChannelModel, connect } from "amqplib";
import pg from "pg";
import { afterAll, beforeAll, beforeEach, expect, inject, it } from "vitest";
import { OrderingModule } from "../src/app.module.js";

const GRAIN = randomUUID();
const FARM = randomUUID();
const RICE = randomUUID();
const EGGS = randomUUID();
const quote: Quote = {
  lines: [
    { productId: RICE, productName: "Rice", sellerId: GRAIN, sellerName: "Grain", quantity: 10, unitPrice: 16_500 },
    { productId: EGGS, productName: "Eggs", sellerId: FARM, sellerName: "Farm", quantity: 2, unitPrice: 15_500 },
  ],
  problems: [],
};

let env: Parameters<typeof OrderingModule.forEnv>[0];
let app: INestApplication;
let catalog: Server;
let answer: { status: number; body: unknown };
let url: string;
let connection: ChannelModel;
let channel: Channel;
const requests: Extract<DomainEvent, { type: "SellerOrderPlaced" }>[] = [];

beforeAll(async () => {
  catalog = createServer((_, response) => {
    response.writeHead(answer.status, { "content-type": "application/json" }).end(JSON.stringify(answer.body));
  });
  await new Promise<void>((resolve) => catalog.listen(0, "127.0.0.1", resolve));
  const { port } = catalog.address() as AddressInfo;

  env = {
    PORT: 0,
    DATABASE_URL: inject("databaseUrl"),
    RABBITMQ_URL: inject("rabbitmqUrl"),
    CATALOG_URL: `http://127.0.0.1:${port}`,
  };
  app = await NestFactory.create(OrderingModule.forEnv(env), { logger: false });
  await app.listen(0, "127.0.0.1");
  url = await app.getUrl();
  await eventually(async () => ((await fetch(`${url}/health/ready`)).ok ? true : undefined));

  connection = await connect(inject("rabbitmqUrl"));
  channel = await connection.createChannel();
  await channel.consume("catalog.stock-requests", (message) => {
    const event = message && domainEvent.parse(JSON.parse(message.content.toString()));
    if (event?.type === "SellerOrderPlaced") requests.push(event);
  }, { noAck: true });
});

beforeEach(() => {
  answer = { status: 200, body: quote };
});

afterAll(async () => {
  await connection?.close();
  await app?.close();
  catalog?.close();
});

const place = (key: string = randomUUID(), buyerName = "Baan Suan Kitchen") =>
  fetch(`${url}/orders`, {
    method: "POST",
    headers: { "content-type": "application/json", "idempotency-key": key },
    body: JSON.stringify({ buyerName, items: [{ productId: RICE, quantity: 10 }, { productId: EGGS, quantity: 2 }] }),
  });

const read = async (id: string) => (await fetch(`${url}/orders/${id}`)).json() as Promise<Order>;
const reply = (event: DomainEvent) => channel.publish("horeca.events", event.type, Buffer.from(JSON.stringify(event)));

async function placed() {
  const response = await place();
  expect(response.status).toBe(201);
  const order = (await response.json()) as Order;
  const [rice, eggs] = order.parts;
  if (!rice || !eggs) throw new Error("expected two parts");
  return { order, rice, eggs };
}

it("asks for stock once per seller", async () => {
  const { order, rice, eggs } = await placed();
  expect(order).toMatchObject({ status: "pending", total: 196_000 });
  const sent = await eventually(async () => {
    const found = requests.filter((request) => [rice.id, eggs.id].includes(request.sellerOrderId));
    return found.length === 2 ? found : undefined;
  });
  expect(sent.find((request) => request.sellerOrderId === rice.id)?.lines).toEqual([{ productId: RICE, quantity: 10 }]);
});

it("keeps the confirmed part and drops the rejected one from the total", async () => {
  const { order, rice, eggs } = await placed();
  const shortages = [{ productId: EGGS, requested: 2, available: 1 }];
  reply({ type: "StockReserved", sellerOrderId: rice.id });
  reply({ type: "StockRejected", sellerOrderId: eggs.id, shortages });

  const settled = await eventually(async () => {
    const current = await read(order.id);
    return current.status === "pending" ? undefined : current;
  });
  expect(settled).toMatchObject({ status: "partially_confirmed", total: 165_000 });
  expect(settled.parts[1]).toMatchObject({ status: "rejected", shortages });
});

it("sets a contradicting answer aside and keeps the first one", async () => {
  const { order, rice } = await placed();
  reply({ type: "StockReserved", sellerOrderId: rice.id });
  const contradiction: DomainEvent = {
    type: "StockRejected",
    sellerOrderId: rice.id,
    shortages: [{ productId: RICE, requested: 10, available: 0 }],
  };
  reply({ type: "StockReserved", sellerOrderId: rice.id });
  await eventually(async () => ((await read(order.id)).parts[0]?.status === "confirmed" ? true : undefined));
  reply(contradiction);

  const dead = await eventually(async () => {
    const message = await channel.get("ordering.stock-decisions.dead", { noAck: true });
    return message ? message.content.toString() : undefined;
  });
  expect(JSON.parse(dead)).toEqual(contradiction);
  expect((await read(order.id)).parts[0]?.status).toBe("confirmed");
});

it("creates one order when the same request is sent ten times at once", async () => {
  const key = randomUUID();
  const responses = await Promise.all(Array.from({ length: 10 }, () => place(key)));
  const orders = (await Promise.all(responses.map((response) => response.json()))) as Order[];
  expect(new Set(orders.map((order) => order.id)).size).toBe(1);
  expect(responses.map((response) => response.status).sort()).toEqual([...Array(9).fill(200), 201]);
  expect((await place(key, "Someone else")).status).toBe(409);
});

it("orders nothing when the catalog fails or cannot price the cart", async () => {
  const before = ((await (await fetch(`${url}/orders`)).json()) as Order[]).length;

  answer = { status: 500, body: {} };
  const unavailable = await place();
  expect([unavailable.status, await unavailable.json()]).toMatchObject([503, { code: "catalog_unavailable" }]);

  const problems = [{ productId: RICE, reason: "unknown_product" }];
  answer = { status: 200, body: { lines: [], problems } };
  const rejected = await place();
  expect([rejected.status, await rejected.json()]).toMatchObject([422, { code: "cart_rejected", problems }]);

  expect(((await (await fetch(`${url}/orders`)).json()) as Order[]).length).toBe(before);
});

it.each([
  ["no idempotency key", "", { buyerName: "A", items: [{ productId: RICE, quantity: 1 }] }],
  ["an empty cart", randomUUID(), { buyerName: "A", items: [] }],
  ["half a unit", randomUUID(), { buyerName: "A", items: [{ productId: RICE, quantity: 0.5 }] }],
])("refuses %s", async (_, key, body) => {
  const response = await fetch(`${url}/orders`, {
    method: "POST",
    headers: { "content-type": "application/json", ...(key && { "idempotency-key": key }) },
    body: JSON.stringify(body),
  });
  expect([response.status, await response.json()]).toMatchObject([400, { code: "invalid_request" }]);
});

it("shows a seller only its own part", async () => {
  const { order } = await placed();
  const mine = (await (await fetch(`${url}/sellers/${FARM}/orders`)).json()) as { orderId: string; sellerId: string }[];
  expect(mine.find((part) => part.orderId === order.id)).toBeDefined();
  expect(new Set(mine.map((part) => part.sellerId))).toEqual(new Set([FARM]));
});

it("clears decided orders after a day when the demo settings are on, and keeps undecided ones", async () => {
  const orders = await Promise.all([1, 2, 3].map(async () => (await place()).json() as Promise<Order>));
  const [old, undecided, recent] = orders.map((order) => order.id);
  const database = new pg.Pool({ connectionString: env.DATABASE_URL });
  try {
    await database.query("update order_parts set status = 'confirmed' where order_id = any($1::uuid[])", [[old, recent]]);
    await database.query("update orders set placed_at = now() - interval '25 hours' where id = any($1::uuid[])", [[old, undecided]]);
    await database.query("update demo_reset set last_at = now() - interval '25 hours'");
    const demo = await NestFactory.create(OrderingModule.forEnv({ ...env, DEMO_RESET: true }), { logger: false });
    await demo.init();
    await demo.close();
  } finally {
    await database.end();
  }
  const statuses = await Promise.all([old, undecided, recent].map(async (id) => (await fetch(`${url}/orders/${id}`)).status));
  expect(statuses).toEqual([404, 200, 200]);
});
