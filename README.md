# HoReCa Marketplace

A B2B ordering system for restaurants, hotels and cafés (HoReCa): fill one cart from several
sellers, pay less per unit when you buy more, and let each seller confirm its own part of the order.

This is a practice project with made-up data, built in small reviewed steps. It is about the parts
of ordering that are hard to get right across services: never selling stock twice, surviving
duplicate messages, and finishing an order when one service was down.

**Try it: https://horeca-marketplace-web.onrender.com** (the free servers sleep, so the first visit
can take about a minute)

> **Status: all six steps are done.** There are no accounts: anyone can act as a buyer or a seller. The demo
> data is reset daily.

**In short**

- 200 buyers going for the last 50 units get exactly 50, with two service instances competing.
- Events are saved in the same transaction as the change they announce, and every consumer accepts
  the same event twice.
- With the broker or the catalog down, orders already placed wait and finish later.
- Load tested with 100,000 past orders on fixed CPU shares. Reusing query plans took 26 % off the
  database's CPU time per order ([how it was measured](docs/adr/0004-reuse-query-plans.md)).
- Business rules are plain TypeScript, written test first. The history shows each failing test
  before the code that makes it pass.

## Run it

You need Docker, Node 24 and pnpm 12.

```bash
pnpm install
pnpm stack:up     # builds and starts everything, returns when it is healthy
pnpm smoke        # places an order through the web server and waits for the answer
```

Open http://localhost:4300. Stop with `pnpm stack:down`.

To work on the code, run only the infrastructure in Docker:

```bash
pnpm infra:up
pnpm dev          # web on 4300, catalog on 4301, ordering on 4302, reloading on change
pnpm check             # lint, types, unit tests, build
pnpm test:integration  # each service against a throwaway Postgres and RabbitMQ
```

With the stack up, three more suites use it from the outside:

```bash
pnpm acceptance   # the rules in plain English: tests/acceptance/features/ordering.feature
pnpm e2e          # a real browser, with keyboard and WCAG 2.2 AA checks
pnpm outage       # stops the broker, the catalog and the database, and checks orders still end up right
```

`pnpm load` puts load on a separate stack of its own. To compare two versions, use the "Load test"
workflow: a computer that is also doing other things gives numbers that mean nothing.

`pnpm e2e` needs a browser once: `pnpm --filter @horeca/e2e exec playwright install chromium`.
The suites leave test products and orders behind; `docker compose down -v` clears them.

The first seconds of `pnpm dev` can log proxy errors, because the web app starts before the services.

## Architecture

```mermaid
flowchart LR
  browser(["Browser"]) --> web["web<br/>React, served by nginx"]
  web -- "/api/catalog" --> catalog["catalog<br/>NestJS"]
  web -- "/api/ordering" --> ordering["ordering<br/>NestJS"]
  catalog --> catalogdb[("Postgres<br/>catalog")]
  ordering --> orderingdb[("Postgres<br/>ordering")]
  catalog <--> broker{{"RabbitMQ"}}
  ordering <--> broker
```

| Path | What it is |
| --- | --- |
| `apps/web` | React + TypeScript (Vite, TanStack Query) |
| `services/catalog` | sellers, products, price tiers and stock |
| `services/ordering` | orders, split per seller, and their status |
| `packages/contracts` | zod schemas for what crosses a service boundary |
| `packages/service-kit` | config, database, outbox, message bus and health checks; no business rules |

### One order, several sellers

```mermaid
sequenceDiagram
  actor buyer as Buyer
  participant ordering
  participant broker as RabbitMQ
  participant catalog
  buyer->>ordering: POST /orders, Idempotency-Key
  ordering->>catalog: POST /quotes, 2 s limit
  catalog-->>ordering: price per line
  Note over ordering: one transaction:<br/>order, one part per seller, one event per part
  ordering-->>buyer: 201, pending
  ordering->>broker: SellerOrderPlaced, once per seller
  broker->>catalog: SellerOrderPlaced
  Note over catalog: one transaction:<br/>lock stock, decide, take stock, reply event
  catalog->>broker: StockReserved or StockRejected
  broker->>ordering: the answer
  buyer->>ordering: GET /orders/:id
  ordering-->>buyer: confirmed, partially confirmed or rejected
```

Each service signs in to its own database and is refused by the other's, so the only way to get
another service's data is to ask that service.

## Deployment

`render.yaml` describes the online demo. After a merge to `main`, CI runs every check above, asks the
host to deploy that commit, waits until all three parts report it, and places a real order. A fork
without the `SITE_URL` repository variable runs the checks and skips the release.

| Setting | Where | |
| --- | --- | --- |
| `DATABASE_URL`, `RABBITMQ_URL` | each service | required |
| `CATALOG_URL` | ordering | required |
| `WRITES_PER_MINUTE`, `DEMO_RESET` | each service | only for a public demo; off when missing |
| `SITE_URL` | GitHub variable | address of the web app |
| `DEPLOY_HOOK_CATALOG`, `DEPLOY_HOOK_ORDERING`, `DEPLOY_HOOK_WEB` | GitHub secrets | the host's deploy hooks |

## Steps

| Step | Result | |
| --- | --- | --- |
| 1 | Workspace, services, Docker stack, CI | done |
| 2 | Pricing, order splitting and order status as plain TypeScript, test first | done |
| 3 | Orders and stock across services: outbox, idempotent consumers, no overselling | done |
| 4 | Web screens for buyer and seller, with accessibility checks | done |
| 5 | Continuous deployment with a smoke test after each release | done |
| 6 | Load test, one measured bottleneck fixed, one refactoring | done |

## Decisions

- [ADR 0001: Two services, a database each, and a small shared kit](docs/adr/0001-two-services-with-their-own-databases.md)
- [ADR 0002: Orders and stock agree through events](docs/adr/0002-orders-and-stock-agree-through-events.md)
- [ADR 0003: Run the demo on free hosts that sleep](docs/adr/0003-run-the-demo-on-free-hosts-that-sleep.md)
- [ADR 0004: Reuse query plans, found by a load test](docs/adr/0004-reuse-query-plans.md)

## How it is built

The code is written with an AI coding tool, Claude Code, under my direction. Its commits carry a
`Co-Authored-By` line. The ADRs also record what the tests caught in its first versions.
