import type { PartState } from "./order-status.js";

/** Money is in satang. */
export function partTotal(lines: readonly { quantity: number; unitPrice: number }[]): number {
  return lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
}

/** A seller that rejects its part sends nothing, so the buyer does not pay for it. */
export function amountOwed(parts: readonly { status: PartState["status"]; total: number }[]): number {
  return parts.filter((part) => part.status !== "rejected").reduce((sum, part) => sum + part.total, 0);
}
