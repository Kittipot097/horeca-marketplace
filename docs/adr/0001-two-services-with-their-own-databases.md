# ADR 0001: Two services, a database each, and a small shared kit

- Status: accepted
- Date: 2026-12-29

## Context

Ordering from several sellers involves two kinds of change. Products, prices and stock change when
sellers work on them. Orders change when buyers place them and sellers answer. The project also
exists to practise the problems that appear when these live in separate processes.

A single application with one database would be simpler, and stock could be reserved in the same
transaction as the order. For a real product at this size, that would be the better start.

## Decision

- Two services: `catalog` owns sellers, products, prices and stock; `ordering` owns orders.
- Each has its own Postgres database and login. The logins cannot connect to each other's database,
  so the boundary is enforced by Postgres and not only by agreement. Locally both databases share
  one server to save memory.
- What crosses the boundary is described by zod schemas in `packages/contracts`.
- `packages/service-kit` holds the plumbing both services need: environment parsing, the connections
  and the health endpoints. Business rules are not allowed in it.
- `/health/live` says the process runs. `/health/ready` also checks Postgres and RabbitMQ. They are
  separate because restarting a service does not repair a broken database.

## Consequences

- Reserving stock can no longer share a transaction with saving the order. Step 3 has to handle
  lost, repeated and late messages.
- A contract change can break the other service. While both live in this repo, the type checker
  catches that; a running older version would still need compatible changes.
- Both services are rebuilt when the kit changes. That is the cost of not keeping two copies.

## Checked on 2026-12-29

- The `ordering` login is refused by the `catalog` database.
- With RabbitMQ stopped, `ready` answers 503 and names it, `live` stays 200, and the service recovers
  by itself about 5 seconds after RabbitMQ starts again.
- Replacing the service containers first broke the web server: nginx kept the old addresses and
  answered 502. It now looks the names up again while running.

## Alternatives considered

- **One application with modules.** Simpler and enough for this traffic, but it would not exercise
  the problems this project is about.
- **A third service for notifications or pricing.** Rejected: nothing yet changes separately enough
  to pay for another deployment.
