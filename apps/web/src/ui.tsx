import type { Order, OrderPart } from "@horeca/contracts";
import { type ReactNode, useEffect } from "react";
import { statusText } from "./format";

export function Page({ title, intro, children }: { title: string; intro?: ReactNode; children: ReactNode }) {
  useEffect(() => {
    document.title = `${title} · HoReCa Marketplace`;
  }, [title]);
  return (
    <main id="main">
      <h1>{title}</h1>
      {intro && <p className="intro">{intro}</p>}
      {children}
    </main>
  );
}

export function StatusTag({ status }: { status: Order["status"] | OrderPart["status"] }) {
  return <span className={`tag tag-${status}`}>{statusText[status]}</span>;
}

export function ErrorNote({ error, onRetry }: { error: Error; onRetry?: () => void }) {
  return (
    <div className="note note-error" role="alert">
      <p>{error.message}</p>
      {onRetry && (
        <button type="button" className="secondary" onClick={onRetry}>
          Try again
        </button>
      )}
    </div>
  );
}
