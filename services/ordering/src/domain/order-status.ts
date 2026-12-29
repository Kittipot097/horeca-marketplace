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
  if (state.status === "pending") return { kind: "changed", state: decision };
  // The broker delivers at least once, so hearing the same answer again is normal.
  if (state.status === decision.status) return { kind: "unchanged" };
  return { kind: "conflict", current: state.status };
}

export function orderStatus(parts: readonly PartState["status"][]): OrderStatus {
  if (parts.includes("pending")) return "pending";
  if (!parts.includes("rejected")) return "confirmed";
  return parts.includes("confirmed") ? "partially_confirmed" : "rejected";
}
