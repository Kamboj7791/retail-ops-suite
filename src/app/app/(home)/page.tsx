import type { Metadata } from "next";
import Link from "next/link";
import { OrderBadge } from "@/components/suite/badge";
import { Figures } from "@/components/suite/figures";
import styles from "@/components/suite/page.module.scss";
import table from "@/components/suite/table.module.scss";
import { formatNumber, formatRupees } from "@/lib/format";
import { type OrderStatus, SALES_PERIODS } from "@/lib/orders";
import { requirePageContext } from "@/server/auth/context";
import { readPageQuery, type SearchParams } from "@/server/http/read-query";
import { dashboardSchema } from "@/server/modules/dashboard/schema";
import { type Dashboard, getDashboard } from "@/server/modules/dashboard/service";
import { RUN_OUT_DAYS, type RunOut } from "@/server/modules/inventory/run-out";
import { LowStockTable } from "../inventory/low-stock-table";
import { WarehouseBars } from "../inventory/warehouse-bars";
import { SalesChart } from "./sales-chart";

export const metadata: Metadata = { title: "Home" };

export default async function DashboardPage({ searchParams }: { searchParams: SearchParams }) {
  const context = await requirePageContext();
  const { days } = await readPageQuery(searchParams, dashboardSchema);
  const dashboard = await getDashboard(context, days);
  const { orders, sales, lowStock, runOut, warehouses } = dashboard;

  return (
    <>
      <div className={styles.header}>
        <h1 className={styles.title}>Welcome, {context.name}</h1>
        {sales ? (
          <nav aria-label="Sales period" className={styles.periods}>
            {SALES_PERIODS.map((period) => (
              <Link key={period} href={`/app?days=${period}`} scroll={false} aria-current={period === days ? "page" : undefined}>
                {period} days
              </Link>
            ))}
          </nav>
        ) : null}
      </div>
      <Figures items={headlines(dashboard)} />

      {sales ? (
        <div className={styles.columns}>
          <section className={styles.section}>
            <div className={styles.sectionHead}>
              <h2>Sales per day</h2>
            </div>
            <SalesChart trend={sales.trend} />
          </section>
          <section className={styles.section}>
            <div className={styles.sectionHead}>
              <h2>Top products, last {days} days</h2>
            </div>
            <TopProducts products={sales.topProducts} />
          </section>
        </div>
      ) : null}

      <div className={styles.columns}>
        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Orders by status</h2>
            <Link href="/app/orders">All orders</Link>
          </div>
          <StatusTable orders={orders} />
        </section>
        <section className={styles.section}>
          <div className={styles.sectionHead}>
            <h2>Runs out first</h2>
          </div>
          <RunOutTable products={runOut} />
        </section>
      </div>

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
            <h2>Low stock</h2>
            {lowStock.total > 0 ? (
              <Link href="/app/inventory/products?stock=low">All {formatNumber(lowStock.total)}</Link>
            ) : null}
          </div>
          <LowStockTable products={lowStock.products} />
        </section>
      </div>
    </>
  );
}

function headlines({ orders, sales, lowStock }: Dashboard) {
  const count = (status: OrderStatus) => orders.byStatus.find((row) => row.status === status)?.count ?? 0;
  const low = {
    label: "Low-stock products",
    value: formatNumber(lowStock.total),
    note: "At or below reorder level",
    alert: lowStock.total > 0,
  };
  if (!sales || !orders.value) {
    return [
      { label: "To pack", value: formatNumber(count("APPROVED")), note: "Approved, stock reserved" },
      { label: "To dispatch", value: formatNumber(count("PACKED")), note: "Packed, waiting for a carrier" },
      { label: "On the way", value: formatNumber(count("DISPATCHED")), note: "Not delivered yet" },
      low,
    ];
  }
  return [
    { label: "Total order value", value: formatRupees(orders.value.salesPaise), note: "Approved to delivered, with GST" },
    { label: `Last ${sales.days} days`, value: formatRupees(sales.valuePaise), note: compare(sales) },
    {
      label: "Pending value",
      value: formatRupees(orders.value.pendingPaise),
      note: `${formatNumber(count("DRAFT"))} drafts, ${formatNumber(count("SUBMITTED"))} submitted`,
    },
    { label: "Awaiting approval", value: formatNumber(count("SUBMITTED")), note: "Submitted orders" },
    low,
  ];
}

function compare({ valuePaise, previousPaise, days }: NonNullable<Dashboard["sales"]>): string {
  if (previousPaise === 0) return `No sales in the ${days} days before`;
  const percent = Math.round((valuePaise / previousPaise - 1) * 100);
  if (percent === 0) return `Same as the ${days} days before`;
  return `${formatNumber(Math.abs(percent))}% ${percent > 0 ? "more" : "less"} than the ${days} days before`;
}

function TopProducts({ products }: { products: NonNullable<Dashboard["sales"]>["topProducts"] }) {
  if (products.length === 0) return <p className={table.empty}>No sales in this period.</p>;
  return (
    <table className={table.table}>
      <thead>
        <tr>
          <th scope="col">Product</th>
          <th scope="col" className={table.number}>
            Units
          </th>
          <th scope="col" className={table.number}>
            Value
          </th>
        </tr>
      </thead>
      <tbody>
        {products.map(({ id, name, units, valuePaise }) => (
          <tr key={id}>
            <td>
              <Link href={`/app/inventory/products/${id}`} className={table.main}>
                {name}
              </Link>
            </td>
            <td className={table.number}>{formatNumber(units)}</td>
            <td className={table.number}>{formatRupees(valuePaise)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function StatusTable({ orders: { byStatus, value } }: Pick<Dashboard, "orders">) {
  return (
    <table className={table.table}>
      <thead>
        <tr>
          <th scope="col">Status</th>
          <th scope="col" className={table.number}>
            Orders
          </th>
          {value ? (
            <th scope="col" className={table.number}>
              Value
            </th>
          ) : null}
        </tr>
      </thead>
      <tbody>
        {byStatus.map(({ status, count, valuePaise }) => (
          <tr key={status}>
            <td>
              <Link href={`/app/orders?status=${status}`} className={table.main}>
                <OrderBadge status={status} />
              </Link>
            </td>
            <td className={table.number}>{formatNumber(count)}</td>
            {valuePaise === null ? null : <td className={table.number}>{formatRupees(valuePaise)}</td>}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function RunOutTable({ products }: { products: RunOut[] }) {
  if (products.length === 0) {
    return <p className={table.empty}>Nothing was dispatched in the last {RUN_OUT_DAYS} days, so there is no forecast.</p>;
  }
  return (
    <>
      <table className={table.table}>
        <thead>
          <tr>
            <th scope="col">Product</th>
            <th scope="col" className={table.number}>
              Available
            </th>
            <th scope="col" className={`${table.wide} ${table.number}`}>
              Per day
            </th>
            <th scope="col" className={table.number}>
              Lasts
            </th>
          </tr>
        </thead>
        <tbody>
          {products.map(({ id, name, available, perDay, daysLeft }) => (
            <tr key={id}>
              <td>
                <Link href={`/app/inventory/products/${id}`} className={table.main}>
                  {name}
                </Link>
              </td>
              <td className={table.number}>{formatNumber(available)}</td>
              <td className={`${table.wide} ${table.number}`}>{formatNumber(Math.round(perDay * 10) / 10)}</td>
              <td className={`${table.number} ${table.nowrap}`}>{formatDaysLeft(daysLeft)}</td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={styles.note}>Available stock divided by average daily dispatches of the last {RUN_OUT_DAYS} days.</p>
    </>
  );
}

function formatDaysLeft(days: number): string {
  if (days === 0) return "None left";
  if (days < 1) return "Under a day";
  return Math.floor(days) === 1 ? "1 day" : `${formatNumber(Math.floor(days))} days`;
}
