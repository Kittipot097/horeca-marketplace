import type { ItemProblem, Product, Quote } from "@horeca/contracts";
import { useMutation, useQuery } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { Link, useNavigate } from "react-router";
import { api } from "../api";
import { useCart } from "../cart";
import { formatMoney } from "../format";
import { ErrorNote, Page } from "../ui";

const NAME_KEY = "horeca.buyer";

function Problems({ problems, products }: { problems: ItemProblem[]; products: Product[] }) {
  const cart = useCart();
  const nameOf = (id: string) => products.find((product) => product.id === id)?.name ?? "One product";
  return (
    <div className="note note-error" role="alert">
      <p>Fix these before ordering:</p>
      <ul>
        {problems.map((problem) => (
          <li key={problem.productId}>
            {problem.reason === "below_minimum" ? (
              <>
                {nameOf(problem.productId)} is sold from {problem.minimum} units.{" "}
                <button type="button" className="secondary" onClick={() => cart.setQuantity(problem.productId, problem.minimum)}>
                  Change to {problem.minimum}
                </button>
              </>
            ) : (
              <>
                {nameOf(problem.productId)} is no longer sold.{" "}
                <button type="button" className="secondary" onClick={() => cart.setQuantity(problem.productId, 0)}>
                  Remove it
                </button>
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}

function QuoteTables({ quote }: { quote: Quote }) {
  const cart = useCart();
  return [...Map.groupBy(quote.lines, (line) => line.sellerName)].map(([sellerName, lines]) => (
    <section key={sellerName} aria-label={sellerName}>
      <h2>{sellerName}</h2>
      <table>
        <thead>
          <tr>
            <th scope="col">Product</th>
            <th scope="col" className="number">Quantity</th>
            <th scope="col" className="number">Each</th>
            <th scope="col" className="number">Total</th>
            <th scope="col"><span className="visually-hidden">Actions</span></th>
          </tr>
        </thead>
        <tbody>
          {lines.map((line) => (
            <tr key={line.productId}>
              <th scope="row">{line.productName}</th>
              <td className="number">{line.quantity}</td>
              <td className="number">{formatMoney(line.unitPrice)}</td>
              <td className="number">{formatMoney(line.unitPrice * line.quantity)}</td>
              <td className="number">
                <button type="button" className="link" onClick={() => cart.setQuantity(line.productId, 0)}>
                  Remove<span className="visually-hidden"> {line.productName}</span>
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  ));
}

export function CartPage() {
  const cart = useCart();
  const navigate = useNavigate();
  const [buyerName, setBuyerName] = useState(() => localStorage.getItem(NAME_KEY) ?? "");
  const products = useQuery({ queryKey: ["products"], queryFn: api.products });
  // The key changes with the cart, so a changed cart is always priced again.
  const quote = useQuery({ queryKey: ["quote", cart.key], queryFn: () => api.quote(cart.items), enabled: cart.items.length > 0 });
  const place = useMutation({
    mutationFn: () => api.placeOrder(cart.key, { buyerName: buyerName.trim(), items: cart.items }),
    onSuccess: (order) => {
      localStorage.setItem(NAME_KEY, buyerName.trim());
      cart.clear();
      void navigate(`/orders/${order.id}`);
    },
  });

  if (cart.items.length === 0) {
    return (
      <Page title="Cart">
        <p>Your cart is empty.</p>
        <Link className="button" to="/">Go to the shop</Link>
      </Page>
    );
  }

  const total = quote.data?.lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0) ?? 0;
  const orderable = quote.data?.problems.length === 0;
  const submit = (event: FormEvent) => {
    event.preventDefault();
    if (orderable && !place.isPending) place.mutate();
  };

  return (
    <Page title="Cart" intro="Each seller confirms its own part. If one runs short, the others still deliver.">
      {quote.isPending && <p role="status">Checking prices…</p>}
      {quote.isError && <ErrorNote error={quote.error} onRetry={() => void quote.refetch()} />}
      {quote.data && (
        <>
          {quote.data.problems.length > 0 && <Problems problems={quote.data.problems} products={products.data ?? []} />}
          <QuoteTables quote={quote.data} />
          <form className="checkout" onSubmit={submit}>
            <p className="total">
              Total <strong>{formatMoney(total)}</strong>
            </p>
            <label htmlFor="buyer">Restaurant name</label>
            <input
              id="buyer"
              required
              maxLength={100}
              pattern=".*\S.*"
              title="Enter the restaurant's name"
              value={buyerName}
              onChange={(event) => setBuyerName(event.target.value)}
              autoComplete="organization"
            />
            {place.isError && <ErrorNote error={place.error} />}
            <button type="submit" disabled={!orderable || place.isPending}>
              {place.isPending ? "Placing order…" : "Place order"}
            </button>
          </form>
        </>
      )}
    </Page>
  );
}
