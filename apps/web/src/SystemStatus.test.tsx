import { reportHealth } from "@horeca/contracts";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { cleanup, render, screen, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { SystemStatus } from "./SystemStatus";

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderWith(respond: (url: string) => Response) {
  vi.stubGlobal("fetch", async (url: string) => respond(url));
  render(
    <QueryClientProvider client={new QueryClient()}>
      <SystemStatus />
    </QueryClientProvider>,
  );
}

const card = (service: string) => {
  const item = screen.getByRole("heading", { name: service }).closest("li");
  if (!item) throw new Error(`no card for ${service}`);
  return within(item);
};

it("shows which dependency is down when a service answers 503", async () => {
  renderWith((url) =>
    url.includes("catalog")
      ? Response.json(reportHealth("catalog", { postgres: "up", rabbitmq: "up" }))
      : Response.json(reportHealth("ordering", { postgres: "up", rabbitmq: "down" }), { status: 503 }),
  );
  expect(await card("catalog").findByText("up")).toBeTruthy();
  expect(await card("ordering").findByText("down")).toBeTruthy();
  expect(card("ordering").getByText("rabbitmq: down")).toBeTruthy();
});

it("says unreachable when the answer is not a health report, such as a proxy error page", async () => {
  renderWith(() => new Response("<h1>502 Bad Gateway</h1>", { status: 502 }));
  expect(await card("catalog").findByText("unreachable")).toBeTruthy();
});
