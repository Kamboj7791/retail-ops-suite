import type { ProductStatus, StockStatus } from "@/lib/inventory";
import styles from "./badge.module.scss";

type Tone = "positive" | "warning" | "critical" | "neutral";

/** Colour never carries the meaning alone: there is always a word. */
export function Badge({ tone, children }: { tone: Tone; children: string }) {
  return (
    <span className={styles.badge} data-tone={tone}>
      {children}
    </span>
  );
}

const STOCK: Record<StockStatus, [Tone, string]> = {
  OK: ["positive", "In stock"],
  LOW: ["warning", "Low stock"],
  OUT: ["critical", "Out of stock"],
};

/** An archived product is not sold, so its stock level no longer needs attention. */
export function ProductBadge({ status, stockStatus }: { status: ProductStatus; stockStatus: StockStatus }) {
  if (status === "ARCHIVED") return <Badge tone="neutral">Archived</Badge>;
  const [tone, label] = STOCK[stockStatus];
  return <Badge tone={tone}>{label}</Badge>;
}
