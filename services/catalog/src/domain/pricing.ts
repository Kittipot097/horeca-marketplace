/** Money is a whole number of satang (1 baht = 100 satang), so adding prices never loses a fraction. */
export type Satang = number;

/** From `minQuantity` units upwards, every unit costs `unitPrice`. */
export interface PriceTier {
  minQuantity: number;
  unitPrice: Satang;
}

/** At least one tier. They can be in any order, and no two share a `minQuantity`. */
export type PriceTiers = readonly [PriceTier, ...PriceTier[]];

export type PriceResult =
  | { ok: true; unitPrice: Satang; total: Satang }
  | { ok: false; reason: "invalid_quantity" }
  | { ok: false; reason: "below_minimum"; minimum: number };

/** The highest tier the quantity reaches sets the price of every unit, not only the units above it. */
export function priceFor(tiers: PriceTiers, quantity: number): PriceResult {
  if (!Number.isInteger(quantity) || quantity < 1) return { ok: false, reason: "invalid_quantity" };

  const reached = tiers.filter((tier) => tier.minQuantity <= quantity);
  const best = reached.sort((a, b) => b.minQuantity - a.minQuantity)[0];
  if (!best) return { ok: false, reason: "below_minimum", minimum: Math.min(...tiers.map((tier) => tier.minQuantity)) };

  return { ok: true, unitPrice: best.unitPrice, total: best.unitPrice * quantity };
}
