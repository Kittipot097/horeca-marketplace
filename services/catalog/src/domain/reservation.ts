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

export function decideReservation(lines: readonly RequestedLine[], stock: ReadonlyMap<string, number>): ReservationDecision {
  throw new Error(`Not written yet: ${lines.length} lines against ${stock.size} products`);
}
