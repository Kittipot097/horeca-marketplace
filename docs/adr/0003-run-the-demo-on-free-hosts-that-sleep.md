# ADR 0003: Run the demo on free hosts that sleep

- Status: accepted
- Date: 2026-12-29

## Context

The demo should be open to anyone and cost nothing. Free hosts stop a service that nobody has called
for a while, free databases and brokers have monthly quotas, and there are no accounts to hold a
visitor responsible.

## Decision

- **Render** runs the two services and serves the web app, **Neon** holds the two databases, each with
  its own login, and **CloudAMQP** runs RabbitMQ. All are in Singapore. `render.yaml` describes the
  Render part; secrets are only in the dashboards.
- **Deploy after the checks, not on push.** Render's automatic deploys are off. The last CI job asks
  for exactly the commit that was tested, waits until all three parts report that commit, and then
  places a real order. If that fails, the release is red.
- **Say that it is waking up.** The web app wakes both services as soon as it opens, explains the wait
  after two seconds, and reloads what failed meanwhile.
- **Clean up without a scheduler.** A running service checks whether the last reset is a day old. A
  scheduler could not reach a sleeping one, and sleeping data bothers nobody.
- **One write limit for all visitors together**, in the memory of each service.

## Consequences

- The first visit after a quiet period takes about a minute.
- Events survive the sleep. An answer for a sleeping `ordering` waits in its queue, and the visitor who
  opens the order wakes it up. This is the outage case of ADR 0002, happening every day.
- `ordering` calls `catalog` over its public address, because free services cannot receive private
  traffic. An order placed while only `catalog` sleeps is refused; trying again works once it is awake.
- One busy visitor can use up the write limit for everybody for a minute. Limiting per address would
  need an address that a visitor cannot make up, and behind two proxies there is only a header.
- The three parts are not replaced at the same moment, so a change to a contract has to work with the
  previous version too.
- A failed release is reported, not undone. Going back is a manual redeploy in the dashboard.

## Alternatives considered

- **One paid server running Docker Compose.** No sleeping and the same setup as locally, but a monthly
  bill and a server to patch, for a demo that is rarely visited.
- **Render's own deploy on push.** Less to set up, but it would release before the tests finish.
- **Pinging the services to keep them awake.** It works against the point of a free plan and would use
  up its monthly hours.
