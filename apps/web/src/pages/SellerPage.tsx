import type { Product, Seller } from "@horeca/contracts";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { type FormEvent, useState } from "react";
import { useSearchParams } from "react-router";
import { api } from "../api";
import { formatMoney, formatTime } from "../format";
import { ErrorNote, Page, StatusTag } from "../ui";

function StockRow({ product }: { product: Product }) {
  const queryClient = useQueryClient();
  const [quantity, setQuantity] = useState("");
  const restock = useMutation({
    mutationFn: () => api.restock(product.id, Number(quantity)),
    onSuccess: () => {
      setQuantity("");
      return queryClient.invalidateQueries({ queryKey: ["products"] });
    },
  });
  const submit = (event: FormEvent) => {
    event.preventDefault();
    restock.mutate();
  };
  const inputId = `restock-${product.id}`;
  return (
    <li className="product">
      <div>
        <h3>{product.name}</h3>
        <p className="muted">{product.unit}</p>
      </div>
      <p>
        <strong>{product.stock}</strong> in stock
      </p>
      <form className="quantity" onSubmit={submit}>
        <label htmlFor={inputId}>
          Add<span className="visually-hidden"> stock of {product.name}</span>
        </label>
        <input id={inputId} type="number" min={1} max={100_000} required value={quantity} onChange={(event) => setQuantity(event.target.value)} />
        <button type="submit" className="secondary" disabled={restock.isPending}>
          Add
        </button>
      </form>
      {restock.isError && <ErrorNote error={restock.error} />}
    </li>
  );
}

function SellerDesk({ seller }: { seller: Seller }) {
  const products = useQuery({ queryKey: ["products"], queryFn: api.products });
  const orders = useQuery({ queryKey: ["seller-orders", seller.id], queryFn: () => api.sellerOrders(seller.id), refetchInterval: 5000 });
  return (
    <>
      <section aria-label="Orders">
        <h2>Orders</h2>
        {orders.isError && <ErrorNote error={orders.error} />}
        {orders.data?.length === 0 && <p>No orders for {seller.name} yet.</p>}
        <ul className="plain">
          {orders.data?.map((part) => (
            <li key={part.id} className="line">
              <span>
                <strong>{part.buyerName}</strong> <span className="muted">{formatTime(part.placedAt)}</span>
                <br />
                {part.lines.map((line) => `${line.quantity} × ${line.productName}`).join(", ")}
              </span>
              <span className="line-end">
                <StatusTag status={part.status} /> {formatMoney(part.total)}
              </span>
            </li>
          ))}
        </ul>
      </section>
      <section aria-label="Stock">
        <h2>Stock</h2>
        {products.isError && <ErrorNote error={products.error} />}
        <ul className="plain">
          {products.data
            ?.filter((product) => product.sellerId === seller.id)
            .map((product) => <StockRow key={product.id} product={product} />)}
        </ul>
      </section>
    </>
  );
}

export function SellerPage() {
  const [params, setParams] = useSearchParams();
  const sellers = useQuery({ queryKey: ["sellers"], queryFn: api.sellers });
  const selected = sellers.data?.find((seller) => seller.id === params.get("seller")) ?? sellers.data?.[0];
  return (
    <Page title="Seller desk" intro="A seller sees only its own part of each order. The demo lets you act as any of them.">
      {sellers.isPending && <p role="status">Loading sellers…</p>}
      {sellers.isError && <ErrorNote error={sellers.error} onRetry={() => void sellers.refetch()} />}
      {selected && (
        <>
          <label htmlFor="seller">Act as</label>
          <select id="seller" value={selected.id} onChange={(event) => setParams({ seller: event.target.value })}>
            {sellers.data?.map((seller) => (
              <option key={seller.id} value={seller.id}>
                {seller.name}
              </option>
            ))}
          </select>
          <SellerDesk key={selected.id} seller={selected} />
        </>
      )}
    </Page>
  );
}
