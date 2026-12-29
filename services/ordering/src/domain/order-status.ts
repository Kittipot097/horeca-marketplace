export interface Shortage {
  productId: string;
  requested: number;
  available: number;
}

/** One seller's part of an order. Only a pending part can change. */
export type PartState = { status: "pending" } | { status: "confirmed" } | { status: "rejected"; shortages: Shortage[] };

export type StockDecision = Exclude<PartState, { status: "pending" }>;

export type DecisionResult =
  | { kind: "changed"; state: PartState }
  | { kind: "unchanged" }
  | { kind: "conflict"; current: PartState["status"] };

export type OrderStatus = "pending" | "confirmed" | "partially_confirmed" | "rejected";

export function applyDecision(state: PartState, decision: StockDecision): DecisionResult {
  throw new Error(`Not written yet: ${state.status} -> ${decision.status}`);
}

export function orderStatus(parts: readonly PartState["status"][]): OrderStatus {
  throw new Error(`Not written yet: ${parts.length} parts`);
}
