import type { Product } from "@horeca/contracts";
import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api } from "../api";
import { useCart } from "../cart";
import { formatMoney } from "../format";
import { ErrorNote, Page } from "../ui";

function Tiers({ product, quantity }: { product: Product; quantity: number }) {
  const tiers = [...product.tiers].sort((a, b) => a.minQuantity - b.minQuantity);
  const reached = tiers.findLast((tier) => quantity >= tier.minQuantity);
  return (
    <ul className="tiers" aria-label={`Prices for ${product.name}`}>
      {tiers.map((tier) => (
        <li key={tier.minQuantity} className={tier === reached ? "tier tier-reached" : "tier"}>
          <span>{tier.minQuantity}+</span> {formatMoney(tier.unitPrice)}
          {tier === reached && <span className="visually-hidden"> (your price)</span>}
        </li>
      ))}
    </ul>
  );
}

function ProductRow({ product }: { product: Product }) {
  const cart = useCart();
  const quantity = cart.quantityOf(product.id);
  const minimum = Math.min(...product.tiers.map((tier) => tier.minQuantity));
  const inputId = `quantity-${product.id}`;
  return (
    <li className="product">
      <div>
        <h3>{product.name}</h3>
        <p className="muted">
          {product.unit} · {product.stock > 0 ? `${product.stock} in stock` : "Out of stock"}
          {minimum > 1 && ` · minimum ${minimum}`}
        </p>
      </div>
      <Tiers product={product} quantity={quantity} />
      <div className="quantity">
        <label htmlFor={inputId}>
          Quantity<span className="visually-hidden"> of {product.name}</span>
        </label>
        <input
          id={inputId}
          type="number"
          inputMode="numeric"
          min={0}
          max={100_000}
          value={quantity || ""}
          placeholder="0"
          onChange={(event) => cart.setQuantity(product.id, Math.min(Number(event.target.value) || 0, 100_000))}
        />
      </div>
    </li>
  );
}

export function ShopPage() {
  const cart = useCart();
  const products = useQuery({ queryKey: ["products"], queryFn: api.products });
  const bySeller = Map.groupBy(products.data ?? [], (product) => product.sellerName);

  return (
    <Page title="Shop" intro="Fill one cart from any of these sellers. The price of every unit drops when you reach the next quantity.">
      {products.isPending && <p role="status">Loading products…</p>}
      {products.isError && <ErrorNote error={products.error} onRetry={() => void products.refetch()} />}
      {[...bySeller].map(([sellerName, items]) => (
        <section key={sellerName} aria-label={sellerName}>
          <h2>{sellerName}</h2>
          <ul className="plain">
            {items.map((product) => (
              <ProductRow key={product.id} product={product} />
            ))}
          </ul>
        </section>
      ))}
      {cart.items.length > 0 && (
        <div className="cart-bar">
          <span>
            {cart.items.length} {cart.items.length === 1 ? "product" : "products"} in your cart
          </span>
          <Link className="button" to="/cart">
            Review cart
          </Link>
        </div>
      )}
    </Page>
  );
}
