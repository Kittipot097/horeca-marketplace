import { describe, expect, it } from "vitest";
import { priceFor, type PriceTiers } from "./pricing.js";

// Jasmine rice, 5 kg bag: 180 baht each, 165 from 10 bags, 150 from 50 bags.
const rice: PriceTiers = [
  { minQuantity: 1, unitPrice: 18_000 },
  { minQuantity: 10, unitPrice: 16_500 },
  { minQuantity: 50, unitPrice: 15_000 },
];

describe("priceFor", () => {
  it("uses the first tier for a small quantity", () => {
    expect(priceFor(rice, 3)).toEqual({ ok: true, unitPrice: 18_000, total: 54_000 });
  });

  it.each([
    [9, 18_000],
    [10, 16_500],
    [49, 16_500],
    [50, 15_000],
    [500, 15_000],
  ])("charges for %i bags at %i satang each", (quantity, unitPrice) => {
    expect(priceFor(rice, quantity)).toEqual({ ok: true, unitPrice, total: unitPrice * quantity });
  });

  it("gives the same price whatever order the tiers are in", () => {
    const [small, medium, large] = rice;
    if (!medium || !large) throw new Error("the fixture needs three tiers");
    expect(priceFor([medium, large, small], 20)).toEqual({ ok: true, unitPrice: 16_500, total: 330_000 });
  });

  it("refuses a quantity below the smallest tier and says what the minimum is", () => {
    const soldByTheDozen: PriceTiers = [
      { minQuantity: 24, unitPrice: 900 },
      { minQuantity: 12, unitPrice: 1_000 },
    ];
    expect(priceFor(soldByTheDozen, 11)).toEqual({ ok: false, reason: "below_minimum", minimum: 12 });
  });

  it.each([0, -1, 1.5, Number.NaN, Number.POSITIVE_INFINITY])("refuses %d as a quantity", (quantity) => {
    expect(priceFor(rice, quantity)).toEqual({ ok: false, reason: "invalid_quantity" });
  });
});
