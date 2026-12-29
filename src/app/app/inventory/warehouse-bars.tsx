import Link from "next/link";
import { formatNumber } from "@/lib/format";
import type { WarehouseSummary } from "@/server/modules/warehouses/service";
import styles from "./warehouse-bars.module.scss";

/** Available and reserved units per warehouse, all drawn to the same scale. */
export function WarehouseBars({ warehouses }: { warehouses: WarehouseSummary[] }) {
  const shown = warehouses.filter(({ active }) => active);
  const largest = Math.max(1, ...shown.map(({ available, reserved }) => available + reserved));
  const width = (units: number) => ({ width: `${(units / largest) * 100}%` });
  if (shown.length === 0) return <p className={styles.empty}>No active warehouses yet.</p>;

  return (
    <div className={styles.chart}>
      <p className={styles.legend}>
        <span data-series="available">Available</span>
        <span data-series="reserved">Reserved</span>
      </p>
      <ul>
        {shown.map(({ id, code, name, city, products, available, reserved }) => (
          <li key={id}>
            <Link href={`/app/inventory/products?warehouse=${id}`} className={styles.row}>
              <span className={styles.name}>
                {name} <span>{city}</span>
              </span>
              <span className={styles.total}>{formatNumber(available + reserved)}</span>
              <span className={styles.bar} aria-hidden>
                {available > 0 ? <span data-series="available" style={width(available)} /> : null}
                {reserved > 0 ? <span data-series="reserved" style={width(reserved)} /> : null}
              </span>
              <span className={styles.tooltip}>
                <strong>{code}</strong>
                <span data-series="available">{formatNumber(available)} available</span>
                <span data-series="reserved">{formatNumber(reserved)} reserved</span>
                <span>{formatNumber(products)} products in stock</span>
              </span>
            </Link>
          </li>
        ))}
      </ul>
    </div>
  );
}
