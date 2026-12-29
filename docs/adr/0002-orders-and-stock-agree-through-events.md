# ADR 0002: Orders and stock agree through events

- Status: accepted
- Date: 2026-12-29

## Context

`ordering` saves orders and `catalog` owns the stock, in different databases (ADR 0001). No
transaction covers both. Either service, the broker or the network can fail between any two steps,
and a message can be lost, repeated or late. Whatever happens, stock must not be sold twice and an
order must not stay undecided once everything runs again.

## Decision

- **Prices synchronously, stock asynchronously.** The buyer has to see the price before ordering, so
  `ordering` asks `catalog` over HTTP, waits at most 2 seconds, and refuses the order when there is no
  answer. Reserving stock can wait, so it goes through RabbitMQ.
- **One event per seller part.** Each part is reserved completely or not at all, and independently of
  the others.
- **Transactional outbox.** An event is inserted in the same transaction as the change it announces.
  A loop publishes it and marks it once the broker confirms. A crash in between publishes it again.
- **Consumers accept repeats.** `catalog` records each answered part under a primary key, in the
  transaction that takes the stock. In `ordering`, the same decision on a decided part changes
  nothing, and a contradicting one is set aside.
- **Row locks in a fixed order** while reserving, plus a `check (stock >= 0)` as the last guard.
- **An idempotency key on `POST /orders`.** The web app creates it with the cart, so a second click
  or a retry after an error returns the first order.
- **Failing messages** are retried with a growing delay, 20 attempts by default, then moved to a
  `.dead` queue. Unreadable or contradicting messages go there at once.

## Consequences

- An order starts as `pending`. The web page has to show that and ask again until it is decided.
- A buyer can be told a price and then find the stock gone. The order page says what was missing.
- Someone has to watch the dead queues. Nothing does yet.
- The outbox and reservation tables only grow. A real system would clear old rows.
- The outbox is polled every 200 ms, which is a small constant load and adds up to that much delay.

## What the tests caught

- **Ready too early.** A service reported ready when connected to the broker but before its queues
  existed. Ready now means that every subscription is receiving.
- **Endless retries.** The retry limit was first left to the queue's `x-delivery-limit`. RabbitMQ
  4.4 does not count messages that a consumer hands back against that limit, so a failing message
  went round forever. The consumer now counts attempts itself.

## Checked

| Claim | Where |
| --- | --- |
| 200 requests for 50 units reserve exactly 50, with two instances | `services/catalog/test` |
| The same event five times takes stock once and answers once | `services/catalog/test` |
| Ten identical orders at once create one | `services/ordering/test` |
| Orders finish after the broker and the catalog were down | `scripts/outage.mjs` |

## Alternatives considered

- **Reserve over HTTP while the buyer waits.** Simpler to follow, but a timeout leaves it unknown
  whether stock was taken, and one slow request would hold up the whole order.
- **Publish right after the commit, without an outbox.** A crash between the two loses the event and
  leaves the order pending forever.
- **A saga library or workflow engine.** There are two steps and nothing to undo yet.
