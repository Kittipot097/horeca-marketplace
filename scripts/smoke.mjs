// Checks a running stack from the outside, through the web server, the way a browser reaches it.
// Usage: node scripts/smoke.mjs [base URL] [commit]
// With a commit it first waits until that version is online everywhere, which covers builds on the host.
import { randomUUID } from "node:crypto";
import { setTimeout as sleep } from "node:timers/promises";

const base = process.argv[2] ?? "http://localhost:4300";
const commit = process.argv[3];
const WAIT_MS = commit ? 15 * 60_000 : 10_000;
let failed = 0;

async function check(name, run) {
  try {
    await run();
    console.log(`ok    ${name}`);
  } catch (error) {
    failed += 1;
    console.log(`FAIL  ${name}: ${error.message}`);
  }
}

async function eventually(run, waitMs) {
  const deadline = Date.now() + waitMs;
  for (;;) {
    try {
      return await run();
    } catch (error) {
      if (Date.now() > deadline) throw error;
      await sleep(Math.min(waitMs / 20, 5000));
    }
  }
}

async function call(path, init) {
  const response = await fetch(base + path, { ...init, signal: AbortSignal.timeout(commit ? 90_000 : 10_000) });
  const body = await response.text();
  if (!response.ok) throw new Error(`${path} answered HTTP ${response.status} ${body.slice(0, 200)}`);
  return body;
}

const post = (body, headers) => ({ method: "POST", headers: { "content-type": "application/json", ...headers }, body: JSON.stringify(body) });

const expectVersion = (found) => {
  if (commit && found !== commit) throw new Error(`still on ${found}`);
};

await Promise.all([
  check("web serves the app", () =>
    eventually(async () => {
      const html = await call("/");
      if (!html.includes('id="root"')) throw new Error("not the app");
      expectVersion(/name="commit" content="([^"]*)"/.exec(html)?.[1]);
    }, WAIT_MS),
  ),
  ...["catalog", "ordering"].map((service) =>
    check(`${service} is ready`, () =>
      eventually(async () => {
        const live = JSON.parse(await call(`/api/${service}/health/live`));
        if (live.service !== service) throw new Error(`answered by ${live.service}`);
        expectVersion(live.commit);
        await call(`/api/${service}/health/ready`);
      }, WAIT_MS),
    ),
  ),
]);

// One real order: prices over HTTP, then the stock decision through the broker and back.
if (!failed) {
  await check("an order is placed and decided", async () => {
    const product = JSON.parse(await call("/api/catalog/products"))[0];
    const items = [{ productId: product.id, quantity: product.tiers[0].minQuantity }];
    const order = JSON.parse(await call("/api/ordering/orders", post({ buyerName: "Smoke test", items }, { "idempotency-key": randomUUID() })));
    await eventually(async () => {
      const { status } = JSON.parse(await call(`/api/ordering/orders/${order.id}`));
      if (status === "pending") throw new Error("still pending");
    }, 30_000);
  });
}

process.exitCode = failed ? 1 : 0;
