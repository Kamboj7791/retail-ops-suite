import type { Metadata } from "next";
import Link from "next/link";
import { Figures } from "@/components/suite/figures";
import styles from "@/components/suite/page.module.scss";
import { formatNumber } from "@/lib/format";
import { requirePageContext } from "@/server/auth/context";
import { getInventoryOverview } from "@/server/modules/inventory/overview";
import { LowStockTable } from "../low-stock-table";
import { MovementsTable } from "../movements-table";
import { WarehouseBars } from "../warehouse-bars";

export const metadata: Metadata = { title: "Inventory" };

export default async function InventoryPage() {
  const { totals, warehouses, lowStock, recentMovements } = await getInventoryOverview(await requirePageContext());

  return (
    <>
      <h1 className={styles.title}>Inventory</h1>
      <Figures
        items={[
          { label: "Products", value: formatNumber(totals.products), note: "Active" },
          { label: "Warehouses", value: formatNumber(totals.warehouses), note: "Active" },
          { label: "Available units", value: formatNumber(totals.available), note: "Free to sell" },
          { label: "Reserved units", value: formatNumber(totals.reserved), note: "Held for approved orders" },
          {
            label: "Low-stock products",
            value: formatNumber(totals.lowStock),
            note: "At or below reorder level",
            alert: totals.lowStock > 0,
          },
        ]}
      />

      <div className={styles.columns}>
        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Stock by warehouse</h2>
            <Link href="/app/inventory/warehouses">All warehouses</Link>
          </div>
          <WarehouseBars warehouses={warehouses} />
        </section>

        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Reorder first</h2>
            {totals.lowStock > 0 ? (
              <Link href="/app/inventory/products?stock=low">All {formatNumber(totals.lowStock)}</Link>
            ) : null}
          </div>
          <LowStockTable products={lowStock} />
        </section>
      </div>

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>Recent stock movements</h2>
          <Link href="/app/inventory/movements">Full history</Link>
        </div>
        <MovementsTable movements={recentMovements} empty="Stock changes will appear here as they are made." />
      </section>
    </>
  );
}
