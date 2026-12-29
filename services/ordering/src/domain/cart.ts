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
  total: number;
}

export function mergeItems(items: readonly CartItem[]): CartItem[] {
  throw new Error(`Not written yet: merge ${items.length} items`);
}

export function splitBySeller(lines: readonly PricedLine[]): SellerPart[] {
  throw new Error(`Not written yet: split ${lines.length} lines`);
}
