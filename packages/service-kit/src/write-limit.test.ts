import { expect, it } from "vitest";
import { MinuteBudget } from "./write-limit.js";

it("allows the limit, then says how long to wait", () => {
  const budget = new MinuteBudget(2);
  expect(budget.take(1_000)).toBe(0);
  expect(budget.take(2_000)).toBe(0);
  expect(budget.take(31_000)).toBe(30);
});

it("starts again after a minute", () => {
  const budget = new MinuteBudget(1);
  expect(budget.take(0)).toBe(0);
  expect(budget.take(59_999)).toBe(1);
  expect(budget.take(60_000)).toBe(0);
});
