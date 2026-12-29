import type { Metadata } from "next";
import Link from "next/link";
import { ProductBadge } from "@/components/suite/badge";
import { Figures } from "@/components/suite/figures";
import styles from "@/components/suite/page.module.scss";
import { StatusToggle } from "@/components/suite/status-toggle";
import table from "@/components/suite/table.module.scss";
import { buttonVariants } from "@/components/ui/button";
import { formatNumber, formatPaise, formatPercent } from "@/lib/format";
import { requirePageContext } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";
import { orNotFound } from "@/server/http/or-not-found";
import { listMovements } from "@/server/modules/inventory/movements";
import { getProduct } from "@/server/modules/products/service";
import { MovementsTable } from "../../movements-table";
import { AdjustStock } from "./adjust-stock";

export const metadata: Metadata = { title: "Product" };

const RECENT = 10;

export default async function ProductPage({ params }: { params: Promise<{ id: string }> }) {
  const context = await requirePageContext();
  const product = await orNotFound(getProduct(context, (await params).id));
  const history = await listMovements(context, { product: product.id }, RECENT);
  const archived = product.status === "ARCHIVED";
  const canAdjust = can(context.role, "stock:adjust") && !archived;

  return (
    <>
      <Link href="/app/inventory/products" className={styles.back}>
        Products
      </Link>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>{product.name}</h1>
          <p className={styles.facts}>
            <span className={table.code}>{product.sku}</span>
            <span>{product.category}</span>
            <ProductBadge {...product} />
          </p>
        </div>
        {can(context.role, "products:manage") ? (
          <div className={styles.headerActions}>
            <StatusToggle path={`/api/v1/products/${product.id}`} archived={archived} />
            <Link href={`/app/inventory/products/${product.id}/edit`} className={buttonVariants({ variant: "outline" })}>
              Edit
            </Link>
          </div>
        ) : null}
      </div>
      {product.description ? <p className={styles.lede}>{product.description}</p> : null}
      <Figures
        items={[
          { label: "Available", value: formatNumber(product.available), alert: !archived && product.stockStatus !== "OK" },
          { label: "Reserved", value: formatNumber(product.reserved) },
          { label: "Total in warehouses", value: formatNumber(product.available + product.reserved) },
          { label: "Reorder level", value: formatNumber(product.reorderLevel) },
          { label: "Price", value: formatPaise(product.pricePaise), note: `plus ${formatPercent(product.taxRateBps)} GST` },
        ]}
      />

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>Stock by warehouse</h2>
        </div>
        {archived ? <p className={styles.note}>Archived products cannot be adjusted. Restore this one first.</p> : null}
        {product.stock.length === 0 ? (
          <p className={table.empty}>There is no active warehouse to keep this product in.</p>
        ) : (
          <table className={table.table}>
            <thead>
              <tr>
                <th scope="col">Warehouse</th>
                <th scope="col" className={table.number}>
                  Available
                </th>
                <th scope="col" className={table.number}>
                  Reserved
                </th>
                <th scope="col" className={`${table.wide} ${table.number}`}>
                  Total
                </th>
                {canAdjust ? (
                  <th scope="col">
                    <span className="sr-only">Actions</span>
                  </th>
                ) : null}
              </tr>
            </thead>
            <tbody>
              {product.stock.map((row) => (
                <tr key={row.warehouseId}>
                  <td>
                    <span className={table.main}>{row.name}</span>
                    <span className={table.sub}>
                      <span className={table.code}>{row.code}</span>
                      {row.active ? "" : " (inactive)"}
                    </span>
                  </td>
                  <td className={table.number}>{formatNumber(row.available)}</td>
                  <td className={table.number}>{formatNumber(row.reserved)}</td>
                  <td className={`${table.wide} ${table.number}`}>{formatNumber(row.available + row.reserved)}</td>
                  {canAdjust ? (
                    <td className={table.number}>
                      {row.active ? (
                        <AdjustStock productId={product.id} productName={product.name} warehouse={row} />
                      ) : null}
                    </td>
                  ) : null}
                </tr>
              ))}
            </tbody>
          </table>
        )}
      </section>

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>History</h2>
          {history.next ? <Link href={`/app/inventory/movements?product=${product.id}`}>Full history</Link> : null}
        </div>
        <MovementsTable movements={history.movements} hideProduct empty="No stock has been recorded for this product yet." />
      </section>
    </>
  );
}
