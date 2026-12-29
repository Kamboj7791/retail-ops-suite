import { formatPaise, formatPercent } from "@/lib/format";
import type { OrderTotals as Totals } from "@/lib/pricing";
import styles from "./order-totals.module.scss";

export function OrderTotals({ subtotalPaise, discountPaise, taxPaise, totalPaise, discountBps }: Totals & { discountBps: number }) {
  return (
    <dl className={styles.totals}>
      <div>
        <dt>Subtotal</dt>
        <dd>{formatPaise(subtotalPaise)}</dd>
      </div>
      {discountBps > 0 ? (
        <div>
          <dt>Discount ({formatPercent(discountBps)})</dt>
          <dd>−{formatPaise(discountPaise)}</dd>
        </div>
      ) : null}
      <div>
        <dt>GST</dt>
        <dd>{formatPaise(taxPaise)}</dd>
      </div>
      <div className={styles.total}>
        <dt>Total</dt>
        <dd>{formatPaise(totalPaise)}</dd>
      </div>
    </dl>
  );
}
