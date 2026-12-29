import type { Order, OrderPart } from "@horeca/contracts";
import { useQuery } from "@tanstack/react-query";
import { Link, useParams } from "react-router";
import { api } from "../api";
import { formatMoney, formatTime } from "../format";
import { ErrorNote, Page, StatusTag } from "../ui";

const explanation: Record<Order["status"], string> = {
  pending: "The sellers are checking their stock. This page updates by itself.",
  confirmed: "Every seller has set your items aside.",
  partially_confirmed: "Some sellers did not have enough stock. You only pay for the confirmed parts.",
  rejected: "No seller had enough stock. You owe nothing.",
};

function Part({ part }: { part: OrderPart }) {
  const nameOf = (id: string) => part.lines.find((line) => line.productId === id)?.productName ?? "A product";
  return (
    <section aria-label={part.sellerName} className={part.status === "rejected" ? "part part-rejected" : "part"}>
      <header>
        <h2>{part.sellerName}</h2>
        <StatusTag status={part.status} />
      </header>
      <ul className="plain">
        {part.lines.map((line) => (
          <li key={line.productId} className="line">
            <span>
              {line.quantity} × {line.productName}
            </span>
            <span>{formatMoney(line.unitPrice * line.quantity)}</span>
          </li>
        ))}
      </ul>
      {part.shortages.length > 0 && (
        <div className="note">
          <ul>
            {part.shortages.map((shortage) => (
              <li key={shortage.productId}>
                {nameOf(shortage.productId)}: you asked for {shortage.requested}, only {shortage.available} left.
              </li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}

export function OrderPage() {
  const { id = "" } = useParams();
  const order = useQuery({
    queryKey: ["order", id],
    queryFn: () => api.order(id),
    refetchInterval: ({ state }) => (state.data && state.data.status !== "pending" ? false : 1000),
  });

  if (!order.data) {
    return (
      <Page title="Order">
        {order.isError ? <ErrorNote error={order.error} onRetry={() => void order.refetch()} /> : <p role="status">Loading order…</p>}
      </Page>
    );
  }
  const { buyerName, placedAt, status, parts, total } = order.data;
  return (
    <Page title="Order" intro={`${buyerName}, ${formatTime(placedAt)}`}>
      <div className="order-status" role="status">
        <StatusTag status={status} />
        <p>{explanation[status]}</p>
      </div>
      {parts.map((part) => (
        <Part key={part.id} part={part} />
      ))}
      <p className="total">
        {status === "pending" ? "Total if everything is in stock" : "You pay"} <strong>{formatMoney(total)}</strong>
      </p>
      <Link to="/orders">All orders</Link>
    </Page>
  );
}
