import type { Metadata } from "next";
import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { z } from "zod";
import { FilterForm } from "@/components/suite/filter-form";
import { FilterSelect, listHref, PageLinks } from "@/components/suite/list-controls";
import styles from "@/components/suite/page.module.scss";
import table from "@/components/suite/table.module.scss";
import { formatNumber } from "@/lib/format";
import { requirePageContext } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";
import { readPageQuery, type SearchParams } from "@/server/http/read-query";
import { listOrders } from "@/server/modules/orders/queries";
import { listOrdersSchema } from "@/server/modules/orders/schema";
import { idSchema, pageSchema } from "@/server/modules/shared-schemas";
import { listWarehouses } from "@/server/modules/warehouses/service";
import { OrdersTable } from "../orders/orders-table";

export const metadata: Metadata = { title: "Fulfilment" };

const STAGES = {
  pack: { status: "APPROVED", label: "To pack", empty: "No approved orders are waiting to be packed." },
  dispatch: { status: "PACKED", label: "To dispatch", empty: "No packed orders are waiting for a carrier." },
  transit: { status: "DISPATCHED", label: "On the way", empty: "No orders are on their way to a customer." },
} as const;
type Stage = keyof typeof STAGES;
const STAGE_NAMES = Object.keys(STAGES) as Stage[];

const querySchema = z.strictObject({
  stage: z.enum(STAGE_NAMES).default("pack"),
  warehouse: idSchema.optional(),
  page: pageSchema,
});

/** The warehouse's work list, oldest order first. */
export default async function FulfilmentPage({ searchParams }: { searchParams: SearchParams }) {
  const context = await requirePageContext();
  if (!can(context.role, "orders:fulfil")) notFound();
  const { stage, warehouse, page } = await readPageQuery(searchParams, querySchema);

  const list = (name: Stage) =>
    listOrders(
      context,
      listOrdersSchema.parse({ status: STAGES[name].status, warehouse, dir: "asc", page: name === stage ? page : 1 }),
    );
  const [warehouses, ...lists] = await Promise.all([listWarehouses(context), ...STAGE_NAMES.map(list)]);
  const { orders, total, pageCount } = lists[STAGE_NAMES.indexOf(stage)]!;
  const href = (changes: object) => listHref("/app/fulfilment", { stage, warehouse, page, ...changes });
  if (page > pageCount) redirect(href({ page: pageCount }));

  return (
    <>
      <h1 className={styles.title}>Fulfilment</h1>
      <p className={styles.lede}>Oldest orders first. Their stock is reserved until they are dispatched.</p>
      <nav aria-label="Stages" className={styles.tabs}>
        {STAGE_NAMES.map((name, index) => (
          <Link key={name} href={href({ stage: name, page: 1 })} aria-current={name === stage ? "page" : undefined}>
            {STAGES[name].label} <span>{formatNumber(lists[index]!.total)}</span>
          </Link>
        ))}
      </nav>
      <FilterForm label="Filter orders" active={Boolean(warehouse)}>
        <FilterSelect
          name="warehouse"
          label="Warehouse"
          all="All warehouses"
          value={warehouse}
          options={warehouses.map(({ id, name }) => [id, name])}
        />
        <input type="hidden" name="stage" value={stage} />
      </FilterForm>
      {orders.length === 0 ? <p className={table.empty}>{STAGES[stage].empty}</p> : <OrdersTable orders={orders} />}
      <PageLinks page={page} pageCount={pageCount} total={total} shown={orders.length} href={(to) => href({ page: to })} />
    </>
  );
}
