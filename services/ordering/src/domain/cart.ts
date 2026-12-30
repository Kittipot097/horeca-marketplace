export interface CartItem {
  productId: string;
  quantity: number;
}

/** A cart item after the catalog has priced it. Money is in satang. */
export interface PricedLine {
  productId: string;
  productName: string;
  sellerId: string;
  sellerName: string;
  quantity: number;
  unitPrice: number;
}

export interface SellerPart {
  sellerId: string;
  sellerName: string;
  lines: PricedLine[];
}

/** Must run before pricing: the price of a product depends on its total quantity. */
export function mergeItems(items: readonly CartItem[]): CartItem[] {
  const quantities = new Map<string, number>();
  for (const { productId, quantity } of items) {
    quantities.set(productId, (quantities.get(productId) ?? 0) + quantity);
  }
  return [...quantities].map(([productId, quantity]) => ({ productId, quantity }));
}

export function splitBySeller(lines: readonly PricedLine[]): SellerPart[] {
  const parts = new Map<string, SellerPart>();
  for (const line of lines) {
    const { sellerId, sellerName } = line;
    const part = parts.get(sellerId) ?? { sellerId, sellerName, lines: [] };
    part.lines.push(line);
    parts.set(sellerId, part);
  }
  return [...parts.values()];
}
