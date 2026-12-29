import type { PlaceOrder } from "@horeca/contracts";
import { createContext, type ReactNode, use, useEffect, useMemo, useState } from "react";
import { z } from "zod";

const STORAGE_KEY = "horeca.cart";
const stored = z.object({ key: z.uuid(), quantities: z.record(z.uuid(), z.int().min(1)) });
type Cart = z.infer<typeof stored>;

const emptyCart = (): Cart => ({ key: crypto.randomUUID(), quantities: {} });

function load(): Cart {
  try {
    return stored.parse(JSON.parse(localStorage.getItem(STORAGE_KEY) ?? ""));
  } catch {
    return emptyCart();
  }
}

interface CartContextValue {
  /** Sent as the idempotency key: the same cart, sent again after an error or a reload, is one order. */
  key: string;
  items: PlaceOrder["items"];
  quantityOf(productId: string): number;
  setQuantity(productId: string, quantity: number): void;
  clear(): void;
}

const CartContext = createContext<CartContextValue | undefined>(undefined);

export function CartProvider({ children }: { children: ReactNode }) {
  const [cart, setCart] = useState(load);
  useEffect(() => localStorage.setItem(STORAGE_KEY, JSON.stringify(cart)), [cart]);

  const value = useMemo<CartContextValue>(
    () => ({
      key: cart.key,
      items: Object.entries(cart.quantities).map(([productId, quantity]) => ({ productId, quantity })),
      quantityOf: (productId) => cart.quantities[productId] ?? 0,
      setQuantity: (productId, quantity) =>
        setCart(({ quantities }) => {
          const { [productId]: _, ...others } = quantities;
          // A changed cart is a different order, so it gets a new key.
          return { key: crypto.randomUUID(), quantities: quantity >= 1 ? { ...others, [productId]: Math.floor(quantity) } : others };
        }),
      clear: () => setCart(emptyCart()),
    }),
    [cart],
  );
  return <CartContext value={value}>{children}</CartContext>;
}

export function useCart(): CartContextValue {
  const cart = use(CartContext);
  if (!cart) throw new Error("useCart needs a CartProvider above it");
  return cart;
}
