import Link from "next/link";
import { Badge, OrderBadge } from "@/components/suite/badge";
import { SortHeader } from "@/components/suite/list-controls";
import table from "@/components/suite/table.module.scss";
import { formatDateTime, formatNumber, formatPaise } from "@/lib/format";
import type { OrderSummary } from "@/server/modules/orders/queries";

type Sort = "date" | "total";
type Direction = "asc" | "desc";
type Props = {
  orders: OrderSummary[];
  hideCustomer?: boolean;
  /** Makes the columns sortable. */
  sorting?: { sort: Sort; dir: Direction; href: (sort: Sort, dir: Direction) => string };
};

export function OrdersTable({ orders, hideCustomer = false, sorting }: Props) {
  // The server leaves totals out for roles that may not see them.
  const hideTotal = orders.every(({ totalPaise }) => totalPaise === null);
  const header = (label: string, sort: Sort, className?: string) =>
    sorting ? (
      <SortHeader
        label={label}
        className={className}
        first="desc"
        current={sorting.sort === sort ? sorting.dir : undefined}
        href={(dir) => sorting.href(sort, dir)}
      />
    ) : (
      <th scope="col" className={className}>
        {label}
      </th>
    );

  return (
    <table className={table.table}>
      <thead>
        <tr>
          <th scope="col">Order</th>
          {hideCustomer ? null : (
            <th scope="col" className={table.wide}>
              Customer
            </th>
          )}
          {header("Created", "date", table.wide)}
          <th scope="col" className={`${table.wide} ${table.number}`}>
            Products
          </th>
          {hideTotal ? null : header("Total", "total", table.number)}
          <th scope="col">Status</th>
        </tr>
      </thead>
      <tbody>
        {orders.map((order) => (
          <tr key={order.id}>
            <td>
              <Link href={`/app/orders/${order.id}`} className={`${table.main} ${table.nowrap}`}>
                {order.number}
              </Link>
              <span className={table.narrow}>{hideCustomer ? formatDateTime(order.createdAt) : order.customerName}</span>
            </td>
            {hideCustomer ? null : <td className={table.wide}>{order.customerName}</td>}
            <td className={`${table.wide} ${table.quiet}`}>{formatDateTime(order.createdAt)}</td>
            <td className={`${table.wide} ${table.number}`}>{formatNumber(order.itemCount)}</td>
            {order.totalPaise === null ? null : <td className={table.number}>{formatPaise(order.totalPaise)}</td>}
            <td>
              {order.hasProblem ? <Badge tone="critical">Problem reported</Badge> : <OrderBadge status={order.status} />}
            </td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
