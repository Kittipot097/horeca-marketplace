import { describe, expect, it } from "vitest";
import { mergeItems, type PricedLine, splitBySeller } from "./cart.js";

const line = (productId: string, sellerId: string, quantity: number, unitPrice: number): PricedLine => ({
  productId,
  productName: productId,
  sellerId,
  sellerName: `${sellerId} Co.`,
  quantity,
  unitPrice,
});

describe("mergeItems", () => {
  it("adds up repeated products, so 6 + 6 bags reach the price for 10", () => {
    const items = [
      { productId: "rice", quantity: 6 },
      { productId: "oil", quantity: 1 },
      { productId: "rice", quantity: 6 },
    ];
    expect(mergeItems(items)).toEqual([
      { productId: "rice", quantity: 12 },
      { productId: "oil", quantity: 1 },
    ]);
  });
});

describe("splitBySeller", () => {
  it("gives each seller its own lines and total, in the order sellers appear in the cart", () => {
    const rice = line("rice", "grain", 12, 16_500);
    const basil = line("basil", "farm", 3, 2_000);
    const flour = line("flour", "grain", 2, 4_000);

    expect(splitBySeller([rice, basil, flour])).toEqual([
      { sellerId: "grain", sellerName: "grain Co.", lines: [rice, flour], total: 206_000 },
      { sellerId: "farm", sellerName: "farm Co.", lines: [basil], total: 6_000 },
    ]);
  });

  it("returns nothing for an empty cart", () => {
    expect(splitBySeller([])).toEqual([]);
  });
});
