export interface RequestedLine {
  productId: string;
  quantity: number;
}

export interface Shortage {
  productId: string;
  requested: number;
  available: number;
}

export type ReservationDecision = { outcome: "reserved" } | { outcome: "rejected"; shortages: Shortage[] };

/** All or nothing: a kitchen that ordered rice and oil from one seller should not receive only the rice. */
export function decideReservation(lines: readonly RequestedLine[], stock: ReadonlyMap<string, number>): ReservationDecision {
  const shortages = lines
    .map(({ productId, quantity }) => ({ productId, requested: quantity, available: stock.get(productId) ?? 0 }))
    .filter(({ requested, available }) => requested > available);
  return shortages.length === 0 ? { outcome: "reserved" } : { outcome: "rejected", shortages };
}
