# ADR 0004: Reuse query plans, found by a load test

- Status: accepted
- Date: 2026-12-30

## Context

Nothing was known about how much load the system takes, or what gives way first. `tests/load` puts it
on a separate stack: `ordering` and `catalog` get one CPU each, Postgres one and a half, and 100,000
past orders are loaded first. Buyers look at the shop, check a price, order from two sellers and ask
every 250 ms until both have answered. Sellers and the order list are read at the same time.

Under too much load, answers from the catalog pile up in front of `ordering`. Buyers then keep asking
about undecided orders, which takes the CPU that would have decided them.

Postgres used the most CPU per order. `pg_stat_statements` showed about 30 statements per order and
over a quarter of their time (2.3 of 8.7 ms) spent planning the same few statements again.

## Decision

Statements with parameters are sent under a name, so Postgres parses and plans them once per
connection. A small `pg.Client` subclass in `service-kit` derives the name from the text, which covers
both services without changing the queries.

## Result

GitHub's standard runner, `main` and the change taking turns, three rounds of 20 s after 10 s of
warm-up ([run](https://github.com/Kittipot097/horeca-marketplace/actions/runs/52673012418)):

| | Before | After |
| --- | --- | --- |
| 80 orders/s: Postgres CPU per order | 6.1 to 6.4 ms | 4.6 to 4.7 ms |
| 80 orders/s: rounds within the limits | 3 of 3 | 3 of 3 |
| 200 orders/s: rounds within the limits | 0 of 3 | 2 of 3 |

The limits are: under 1 % failed, p95 below 300 ms per page and 2 s per decision, every order decided.

- 200 orders per second is the edge on this machine, not a promise. On a faster runner both versions
  passed there, and p95 of placing an order went from 84 and 126 ms to 37 and 43 ms.
- At 80 per second response times varied more between rounds than between versions.
- The CPU time of the two services did not change.
- One request in one earlier round failed for an unknown reason. It did not happen again in this run.
  `ordering` now logs why the catalog gave no answer, which it did not do before.

## Consequences

- The text of a statement must stay fixed, with values only as parameters. Text put together from
  values would add a plan for each value to every connection.
- It needs a direct connection, or a pooler that supports prepared statements.
- What gives way next is `ordering`: buyers' questions and the catalog's answers share one process.
  Handling events in a process of their own would be the next step, once there is a need for it.

## Also tried

- **Recording a stock decision in one statement instead of four.** It saved 3 to 8 % of the CPU of
  `ordering`, but repeated a domain rule in SQL. Taken out again.
- **An index for the seller desk.** Expected to be needed and it was not: with 200,000 parts it answers
  in about 3 ms.
- **Comparing on a laptop.** The same build used between 3 and 50 ms of CPU per order there.
