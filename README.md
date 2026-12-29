# HoReCa Marketplace

A B2B ordering system for restaurants, hotels and cafés (HoReCa): fill one cart from several
sellers, pay less per unit when you buy more, and let each seller confirm its own part of the order.

This is a practice project with made-up data, built in small reviewed steps. It is about the parts
of ordering that are hard to get right across services: never selling stock twice, surviving
duplicate messages, and finishing an order when one service was down.

> **Status: step 1 of 6.** The services, their databases, the broker, the web app and CI are wired
> together and checked end to end. There is no ordering feature yet.

## Run it

You need Docker, Node 24 and pnpm 12.

```bash
pnpm install
pnpm stack:up     # builds and starts everything, returns when it is healthy
pnpm smoke        # checks the running stack through the web server
```

Open http://localhost:4300. Stop with `pnpm stack:down`.

To work on the code, run only the infrastructure in Docker:

```bash
pnpm infra:up
pnpm dev          # web on 4300, catalog on 4301, ordering on 4302, reloading on change
pnpm check        # lint, types, tests with coverage, build: the same as CI
```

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
| `packages/service-kit` | config, connections and health checks; no business rules |

Each service signs in to its own database and is refused by the other's, so the only way to get
another service's data is to ask that service.

## Steps

| Step | Result | |
| --- | --- | --- |
| 1 | Workspace, services, Docker stack, CI | done |
| 2 | Pricing, order splitting and order status as plain TypeScript, test first | next |
| 3 | Orders and stock across services: outbox, idempotent consumers, no overselling | |
| 4 | Web screens for buyer and seller, with accessibility checks | |
| 5 | Continuous deployment with a smoke test after each release | |
| 6 | Load test, one measured bottleneck fixed, one refactoring | |

## Decisions

- [ADR 0001: Two services, a database each, and a small shared kit](docs/adr/0001-two-services-with-their-own-databases.md)

## How it is built

I build this with an AI coding tool (Claude Code). Commits it helped with carry a `Co-Authored-By`
line. From step 2 on, this section will name the parts I wrote myself.
