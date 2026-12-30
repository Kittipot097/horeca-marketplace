import { expect, it } from "vitest";
import { amountOwed, partTotal } from "./order-total.js";

it("adds up the lines of a part", () => {
  expect(partTotal([{ quantity: 12, unitPrice: 16_500 }, { quantity: 2, unitPrice: 4_000 }])).toBe(206_000);
});

it("charges for pending and confirmed parts, but not for rejected ones", () => {
  const parts = [
    { status: "confirmed", total: 100 },
    { status: "pending", total: 20 },
    { status: "rejected", total: 3 },
  ] as const;
  expect(amountOwed(parts)).toBe(120);
});
