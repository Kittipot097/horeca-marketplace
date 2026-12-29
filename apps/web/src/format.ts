import type { Order, OrderPart } from "@horeca/contracts";

const baht = new Intl.NumberFormat("en-TH", { style: "currency", currency: "THB", currencyDisplay: "narrowSymbol", minimumFractionDigits: 0, maximumFractionDigits: 2 });
const dateTime = new Intl.DateTimeFormat("en-GB", { dateStyle: "medium", timeStyle: "short" });

export const formatMoney = (satang: number) => baht.format(satang / 100);
export const formatTime = (iso: string) => dateTime.format(new Date(iso));

export const statusText: Record<Order["status"] | OrderPart["status"], string> = {
  pending: "Checking stock",
  confirmed: "Confirmed",
  partially_confirmed: "Partly confirmed",
  rejected: "Not available",
};
