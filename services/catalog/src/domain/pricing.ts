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

export function priceFor(tiers: PriceTiers, quantity: number): PriceResult {
  throw new Error(`Not written yet: price ${quantity} units with ${tiers.length} tiers`);
}
