import { describe, expect, it } from "vitest";
import { healthReport, reportHealth } from "./health.js";

describe("reportHealth", () => {
  it("is up when every check is up", () => {
    expect(reportHealth("catalog", { postgres: "up", rabbitmq: "up" }).status).toBe("up");
  });

  it("is down when any check is down", () => {
    expect(reportHealth("catalog", { postgres: "up", rabbitmq: "down" }).status).toBe("down");
  });

  it("produces a body that matches the published schema", () => {
    const report = reportHealth("ordering", { postgres: "down" });
    expect(healthReport.parse(report)).toEqual(report);
  });
});
