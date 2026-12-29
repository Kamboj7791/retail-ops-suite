import type { Metadata } from "next";
import Link from "next/link";
import { FilterForm } from "@/components/suite/filter-form";
import styles from "@/components/suite/page.module.scss";
import table from "@/components/suite/table.module.scss";
import { buttonVariants } from "@/components/ui/button";
import { ADJUSTMENT_TYPES, ADJUSTMENTS } from "@/lib/inventory";
import { requirePageContext } from "@/server/auth/context";
import { readPageQuery, type SearchParams } from "@/server/http/read-query";
import { listMovements } from "@/server/modules/inventory/movements";
import { listMovementsSchema } from "@/server/modules/inventory/schema";
import { listWarehouses } from "@/server/modules/warehouses/service";
import { MovementsTable } from "../movements-table";

export const metadata: Metadata = { title: "Stock history" };

export default async function MovementsPage({ searchParams }: { searchParams: SearchParams }) {
  const context = await requirePageContext();
  const query = await readPageQuery(searchParams, listMovementsSchema);
  const [{ movements, next }, warehouses] = await Promise.all([listMovements(context, query), listWarehouses(context)]);

  const { after, ...filters } = query;
  const href = (position?: string) =>
    `/app/inventory/movements?${new URLSearchParams({ ...filters, ...(position && { after: position }) })}`;

  return (
    <>
      <h1 className={styles.title}>Stock history</h1>
      <p className={styles.lede}>Every change to stock, newest first. Entries cannot be edited or deleted.</p>
      <FilterForm label="Filter history" active={Boolean(query.warehouse || query.type)}>
        {query.product ? <input type="hidden" name="product" value={query.product} /> : null}
        <select name="warehouse" aria-label="Warehouse" defaultValue={query.warehouse ?? ""}>
          <option value="">All warehouses</option>
          {warehouses.map(({ id, name }) => (
            <option key={id} value={id}>
              {name}
            </option>
          ))}
        </select>
        <select name="type" aria-label="Type of change" defaultValue={query.type ?? ""}>
          <option value="">All changes</option>
          {ADJUSTMENT_TYPES.map((type) => (
            <option key={type} value={type}>
              {ADJUSTMENTS[type].label}
            </option>
          ))}
        </select>
      </FilterForm>
      {query.product ? (
        <p className={styles.note}>
          Showing one product{movements[0] ? `: ${movements[0].product.name}` : ""}.{" "}
          <Link href="/app/inventory/movements">Show all products</Link>
        </p>
      ) : null}
      <MovementsTable movements={movements} empty="No stock changes match these filters." />
      <nav aria-label="Pages" className={table.pages}>
        {after ? (
          <Link href={href()} className={buttonVariants({ variant: "outline", size: "sm" })}>
            Newest
          </Link>
        ) : null}
        {next ? (
          <Link href={href(next)} className={buttonVariants({ variant: "outline", size: "sm" })}>
            Older
          </Link>
        ) : null}
      </nav>
    </>
  );
}
