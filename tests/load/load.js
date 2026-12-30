// Runs inside the official k6 image, see run.mjs. Arrival rates are fixed, so a slow server gets a
// growing queue instead of fewer requests, as it would from real visitors.
import { check, sleep } from "k6";
import http from "k6/http";
import { Counter, Trend } from "k6/metrics";

const BASE = __ENV.BASE;
const RATE = Number(__ENV.RATE);
const DURATION = __ENV.DURATION;
const id = (n) => `00000000-0000-4000-8000-000000000${n}`;
const PRODUCTS = [["101", "102"], ["104", "105", "106"], ["107", "108"]]; // per seller

const undecided = new Counter("orders_undecided");
const decided = new Counter("orders_decided");
const decision = new Trend("decision_time", true);

const arrivals = (exec, rate) => ({
  executor: "constant-arrival-rate", exec, rate, timeUnit: "1s", duration: DURATION, preAllocatedVUs: rate * 2, maxVUs: rate * 20,
});
const PAGES = ["products", "quote", "place order", "order", "recent orders", "seller desk"];

export const options = {
  scenarios: {
    buyers: arrivals("buyer", RATE),
    sellers: arrivals("seller", Math.max(1, Math.round(RATE / 5))),
    overview: arrivals("overview", Math.max(1, Math.round(RATE / 5))),
  },
  summaryTrendStats: ["count", "med", "p(95)", "p(99)", "max"],
  // A threshold per page is also what makes k6 report each page separately.
  thresholds: {
    http_req_failed: ["rate<0.01"],
    // Without these a script error would send no orders and still meet every limit.
    checks: ["rate>0.99"],
    orders_decided: [`count>${RATE}`],
    orders_undecided: ["count<1"],
    dropped_iterations: ["count<1"],
    decision_time: ["p(95)<2000"],
    ...Object.fromEntries(PAGES.map((page) => [`http_req_duration{name:${page}}`, ["p(95)<300"]])),
  },
};

const pick = (list) => list[Math.floor(Math.random() * list.length)];
const noted = (response, name) => {
  if (response.status >= 400 || response.status === 0) console.error(`${name}: ${response.status} ${response.error || response.body}`);
  return response;
};
const get = (path, name) => noted(http.get(BASE + path, { tags: { name } }), name);
const post = (path, body, name, headers = {}) =>
  noted(http.post(BASE + path, JSON.stringify(body), { headers: { "content-type": "application/json", ...headers }, tags: { name } }), name);

/** Looks at the shop, checks the price, orders from two sellers and waits for both to answer. */
export function buyer() {
  get("/api/catalog/products", "products");
  const first = Math.floor(Math.random() * 3);
  const items = [first, (first + 1) % 3].map((seller) => ({ productId: id(pick(PRODUCTS[seller])), quantity: 1 }));
  post("/api/catalog/quotes", { items }, "quote");
  const placed = post("/api/ordering/orders", { buyerName: "Load test", items }, "place order", { "idempotency-key": crypto.randomUUID() });
  if (!check(placed, { "order accepted": (r) => r.status === 201 })) return;

  const start = Date.now();
  while (Date.now() - start < 15000) {
    sleep(0.25);
    const order = get(`/api/ordering/orders/${placed.json("id")}`, "order");
    if (order.status === 200 && order.json("status") !== "pending") {
      decided.add(1);
      decision.add(Date.now() - start);
      return;
    }
  }
  undecided.add(1);
}

export function seller() {
  get(`/api/ordering/sellers/${id(pick(["001", "002", "003"]))}/orders`, "seller desk");
}

export function overview() {
  get("/api/ordering/orders", "recent orders");
}

export function handleSummary({ metrics }) {
  const row = (label, trend) =>
    label.padEnd(15) + ["count", "med", "p(95)", "p(99)", "max"].map((s) => String(Math.round(trend?.values[s] ?? 0)).padStart(8)).join("");
  const count = (name) => metrics[name]?.values.count ?? 0;
  const lines = [
    `${RATE} orders/s for ${DURATION}`,
    "ms".padEnd(15) + ["count", "median", "p95", "p99", "max"].map((s) => s.padStart(8)).join(""),
    ...PAGES.map((page) => row(page, metrics[`http_req_duration{name:${page}}`])),
    row("decision", metrics.decision_time),
    `failed ${((metrics.http_req_failed?.values.rate ?? 0) * 100).toFixed(2)} %   undecided ${count("orders_undecided")}   not started ${count("dropped_iterations")}`,
  ];
  return { stdout: `${lines.join("\n")}\n` };
}
