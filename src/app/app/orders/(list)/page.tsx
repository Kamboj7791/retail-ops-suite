import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import { FilterForm } from "@/components/suite/filter-form";
import { FilterSelect, listHref, PageLinks } from "@/components/suite/list-controls";
import styles from "@/components/suite/page.module.scss";
import table from "@/components/suite/table.module.scss";
import { buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ORDER_STATUSES, STATUS_LABELS } from "@/lib/orders";
import { requirePageContext } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";
import { readPageQuery, type SearchParams } from "@/server/http/read-query";
import { listOrders } from "@/server/modules/orders/queries";
import { type ListOrdersQuery, listOrdersSchema } from "@/server/modules/orders/schema";
import { FULFILMENT } from "@/server/modules/orders/rules";
import { listWarehouses } from "@/server/modules/warehouses/service";
import { OrdersTable } from "../orders-table";

export const metadata: Metadata = { title: "Orders" };

export default async function OrdersPage({ searchParams }: { searchParams: SearchParams }) {
  const context = await requirePageContext();
  const seesMoney = can(context.role, "metrics:revenue");
  const asked = await readPageQuery(searchParams, listOrdersSchema);
  const query: ListOrdersQuery = seesMoney ? asked : { ...asked, min: undefined, max: undefined, sort: "date" };
  const [{ orders, total, page, pageCount }, warehouses] = await Promise.all([
    listOrders(context, query),
    listWarehouses(context),
  ]);
  if (page > pageCount) redirect(href(query, { page: pageCount }));

  const statuses = can(context.role, "orders:read-all") ? ORDER_STATUSES : [...FULFILMENT, "CANCELLED" as const];
  const mayCreate = can(context.role, "orders:write-own");
  const filtered = Boolean(query.q || query.status || query.warehouse || query.min !== undefined || query.max !== undefined);

  return (
    <>
      <div className={styles.header}>
        <h1 className={styles.title}>Orders</h1>
        {mayCreate ? (
          <Link href="/app/orders/new" className={buttonVariants()}>
            New order
          </Link>
        ) : null}
      </div>
      <FilterForm label="Find orders" active={filtered}>
        <Input
          type="search"
          name="q"
          aria-label="Search by order number or customer"
          placeholder="Order number or customer"
          defaultValue={query.q}
          maxLength={80}
        />
        <FilterSelect
          name="status"
          label="Status"
          all="Any status"
          value={query.status}
          options={statuses.map((status) => [status, STATUS_LABELS[status]])}
        />
        <FilterSelect
          name="warehouse"
          label="Warehouse"
          all="All warehouses"
          value={query.warehouse}
          options={warehouses.map(({ id, name }) => [id, name])}
        />
        {seesMoney ? (
          <>
            <Input {...VALUE_INPUT} name="min" aria-label="Lowest total in rupees" placeholder="From ₹" defaultValue={query.min} />
            <Input {...VALUE_INPUT} name="max" aria-label="Highest total in rupees" placeholder="To ₹" defaultValue={query.max} />
          </>
        ) : null}
        {query.customer ? <input type="hidden" name="customer" value={query.customer} /> : null}
        <input type="hidden" name="sort" value={query.sort} />
        <input type="hidden" name="dir" value={query.dir} />
      </FilterForm>
      {query.customer ? (
        <p className={styles.note}>
          Showing one customer{orders[0] ? `: ${orders[0].customerName}` : ""}. <Link href="/app/orders">Show all customers</Link>
        </p>
      ) : null}

      {orders.length === 0 ? (
        <p className={table.empty}>
          <strong>{filtered ? "No orders match" : "No orders yet"}</strong>
          {filtered
            ? "Try fewer words, or clear the filters."
            : mayCreate
              ? "Create the first one with New order."
              : "Orders appear here once an admin has approved them."}
        </p>
      ) : (
        <OrdersTable
          orders={orders}
          sorting={
            seesMoney
              ? { sort: query.sort, dir: query.dir, href: (sort, dir) => href(query, { sort, dir, page: 1 }) }
              : undefined
          }
        />
      )}
      <PageLinks
        page={page}
        pageCount={pageCount}
        total={total}
        shown={orders.length}
        href={(to) => href(query, { page: to })}
      />
    </>
  );
}

const VALUE_INPUT = { type: "number", min: 0, max: 1_000_000_000, step: 1 } as const;

const href = (query: ListOrdersQuery, changes: Partial<ListOrdersQuery>) =>
  listHref("/app/orders", { ...query, ...changes });
