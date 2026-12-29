import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { api } from "../api";
import { formatMoney, formatTime } from "../format";
import { ErrorNote, Page, StatusTag } from "../ui";

export function OrdersPage() {
  const orders = useQuery({ queryKey: ["orders"], queryFn: api.orders });
  return (
    <Page title="Orders" intro="The demo has no accounts, so everyone sees the 50 latest orders.">
      {orders.isPending && <p role="status">Loading orders…</p>}
      {orders.isError && <ErrorNote error={orders.error} onRetry={() => void orders.refetch()} />}
      {orders.data?.length === 0 && <p>No orders yet. Place one from the shop.</p>}
      <ul className="plain">
        {orders.data?.map((order) => (
          <li key={order.id} className="line">
            <span>
              <Link to={`/orders/${order.id}`}>
                {order.buyerName}, {formatTime(order.placedAt)}
              </Link>
              <span className="muted"> · {order.parts.map((part) => part.sellerName).join(", ")}</span>
            </span>
            <span className="line-end">
              <StatusTag status={order.status} /> {formatMoney(order.total)}
            </span>
          </li>
        ))}
      </ul>
    </Page>
  );
}
