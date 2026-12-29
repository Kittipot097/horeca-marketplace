import { describe, expect, it } from "vitest";
import { decideReservation } from "./reservation.js";

const stock = new Map([
  ["rice", 50],
  ["oil", 4],
]);

describe("decideReservation", () => {
  it("reserves when every line fits, down to the last unit", () => {
    const lines = [
      { productId: "rice", quantity: 50 },
      { productId: "oil", quantity: 1 },
    ];
    expect(decideReservation(lines, stock)).toEqual({ outcome: "reserved" });
  });

  it("rejects the whole request when one line does not fit, and names only that line", () => {
    const lines = [
      { productId: "rice", quantity: 10 },
      { productId: "oil", quantity: 5 },
    ];
    expect(decideReservation(lines, stock)).toEqual({
      outcome: "rejected",
      shortages: [{ productId: "oil", requested: 5, available: 4 }],
    });
  });

  it("treats a product it does not know as out of stock", () => {
    expect(decideReservation([{ productId: "saffron", quantity: 1 }], stock)).toEqual({
      outcome: "rejected",
      shortages: [{ productId: "saffron", requested: 1, available: 0 }],
    });
  });
});
