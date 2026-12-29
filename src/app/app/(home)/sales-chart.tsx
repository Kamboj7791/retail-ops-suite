import table from "@/components/suite/table.module.scss";
import { formatDay, formatNumber, formatRupees } from "@/lib/format";
import type { SalesReport } from "@/server/modules/orders/reports";
import styles from "./sales-chart.module.scss";

/** One bar per day. The table below it holds the same numbers for everyone who cannot hover. */
export function SalesChart({ trend }: Pick<SalesReport, "trend">) {
  const highest = Math.max(...trend.map(({ valuePaise }) => valuePaise));
  const [first, last] = [trend[0]!, trend.at(-1)!];
  if (highest === 0) return <p className={table.empty}>No sales in this period.</p>;

  return (
    <figure className={styles.chart}>
      <p className={styles.top}>{formatRupees(highest)}</p>
      <ol className={styles.bars} aria-hidden>
        {trend.map(({ day, orders, valuePaise }, index) => (
          <li key={day} data-side={index < trend.length / 2 ? "left" : "right"}>
            <span className={styles.bar} style={{ height: `${(valuePaise / highest) * 100}%` }} />
            <span className={styles.tooltip}>
              <strong>{formatRupees(valuePaise)}</strong>
              <span>
                {formatDay(day)}, {formatNumber(orders)} {orders === 1 ? "order" : "orders"}
              </span>
            </span>
          </li>
        ))}
      </ol>
      <p className={styles.days} aria-hidden>
        <span>{formatDay(first.day)}</span>
        <span>{formatDay(last.day)}</span>
      </p>
      <details className={styles.details}>
        <summary>Show as a table</summary>
        <table className={table.table}>
          <thead>
            <tr>
              <th scope="col">Day</th>
              <th scope="col" className={table.number}>
                Orders
              </th>
              <th scope="col" className={table.number}>
                Value
              </th>
            </tr>
          </thead>
          <tbody>
            {trend.toReversed().map(({ day, orders, valuePaise }) => (
              <tr key={day}>
                <td>{formatDay(day)}</td>
                <td className={table.number}>{formatNumber(orders)}</td>
                <td className={table.number}>{formatRupees(valuePaise)}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </details>
    </figure>
  );
}
