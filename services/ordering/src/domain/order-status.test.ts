import { describe, expect, it } from "vitest";
import { applyDecision, orderStatus, type StockDecision } from "./order-status.js";

const confirmed: StockDecision = { status: "confirmed" };
const rejected: StockDecision = { status: "rejected", shortages: [{ productId: "oil", requested: 5, available: 4 }] };

describe("applyDecision", () => {
  it.each([confirmed, rejected])("moves a pending part to $status", (decision) => {
    expect(applyDecision({ status: "pending" }, decision)).toEqual({ kind: "changed", state: decision });
  });

  it.each([confirmed, rejected])("changes nothing when the $status decision is delivered again", (decision) => {
    expect(applyDecision(decision, decision)).toEqual({ kind: "unchanged" });
  });

  it("reports a conflict instead of overturning a decision", () => {
    expect(applyDecision(confirmed, rejected)).toEqual({ kind: "conflict", current: "confirmed" });
    expect(applyDecision(rejected, confirmed)).toEqual({ kind: "conflict", current: "rejected" });
  });
});

describe("orderStatus", () => {
  it.each([
    [["pending", "confirmed"], "pending"],
    [["pending", "rejected"], "pending"],
    [["confirmed", "confirmed"], "confirmed"],
    [["rejected", "rejected"], "rejected"],
    [["confirmed", "rejected"], "partially_confirmed"],
  ] as const)("%j is %s", (parts, status) => {
    expect(orderStatus(parts)).toBe(status);
  });
});
