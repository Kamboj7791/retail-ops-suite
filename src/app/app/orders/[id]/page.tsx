import type { Metadata } from "next";
import Link from "next/link";
import { OrderBadge } from "@/components/suite/badge";
import styles from "@/components/suite/page.module.scss";
import table from "@/components/suite/table.module.scss";
import { buttonVariants } from "@/components/ui/button";
import { formatAddress } from "@/lib/customers";
import { formatDateTime, formatNumber, formatPaise, formatPercent } from "@/lib/format";
import { STATUS_LABELS } from "@/lib/orders";
import { requirePageContext } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";
import { orNotFound } from "@/server/http/or-not-found";
import { getOrder } from "@/server/modules/orders/queries";
import { OrderTotals } from "../order-totals";
import { OrderActions } from "./order-actions";
import { OrderProgress } from "./order-progress";
import layout from "./order.module.scss";

export const metadata: Metadata = { title: "Order" };

const ACTION_LABELS = {
  CREATE: "Created",
  SUBMIT: "Submitted for approval",
  WITHDRAW: "Withdrawn to draft",
  CANCEL: "Cancelled",
  APPROVE: "Approved",
  REJECT: "Rejected",
  RESERVE: "Stock reserved",
  REPORT: "Problem reported",
  PACK: "Packed",
  DISPATCH: "Dispatched",
  DELIVER: "Delivered",
} as const;

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const context = await requirePageContext();
  const order = await orNotFound(getOrder(context, (await params).id));
  const { customer, warehouse } = order;
  // Stock only matters until the decision is made.
  const undecided = order.status === "DRAFT" || order.status === "SUBMITTED";
  const short = undecided ? order.items.filter(({ available, quantity }) => available < quantity).length : 0;

  return (
    <>
      <Link href="/app/orders" className={styles.back}>
        Orders
      </Link>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>{order.number}</h1>
          <p className={styles.facts}>
            <OrderBadge status={order.status} />
            <span>{customer.name}</span>
            <span>Created by {order.createdBy}</span>
          </p>
        </div>
        <OrderActions id={order.id} version={order.version} actions={order.actions}>
          {order.canEdit ? (
            <Link href={`/app/orders/${order.id}/edit`} className={buttonVariants({ variant: "outline" })}>
              Edit
            </Link>
          ) : null}
        </OrderActions>
      </div>

      <OrderProgress status={order.status} timeline={order.timeline} />

      {short > 0 ? (
        <p className={`${styles.note} ${table.warning}`}>
          {warehouse.name} does not have enough stock for {short === 1 ? "1 product" : `${short} products`}. The order cannot
          be approved until it does.
        </p>
      ) : null}
      {order.status === "SUBMITTED" && short === 0 ? (
        <p className={styles.note}>Everything is in stock now. Approval checks this again, but does not reserve stock yet.</p>
      ) : null}
      {order.status === "APPROVED" ? (
        <p className={styles.note}>Stock was checked on approval. It is not reserved for this order yet.</p>
      ) : null}

      <div className={layout.columns}>
        <section>
          <h2>Products</h2>
          <table className={table.table}>
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col" className={`${table.wide} ${table.number}`}>
                  Price
                </th>
                <th scope="col" className={table.number}>
                  Quantity
                </th>
                {undecided ? (
                  <th scope="col" className={`${table.wide} ${table.number}`}>
                    In stock
                  </th>
                ) : null}
                <th scope="col" className={table.number}>
                  With GST
                </th>
              </tr>
            </thead>
            <tbody>
              {order.items.map((item) => {
                const tone = undecided && item.available < item.quantity ? table.warning : "";
                return (
                  <tr key={item.productId}>
                    <td>
                      <Link href={`/app/inventory/products/${item.productId}`} className={table.main}>
                        {item.name}
                      </Link>
                      <span className={table.sub}>
                        <span className={table.code}>{item.sku}</span>, {formatPercent(item.taxRateBps)} GST
                      </span>
                      {undecided ? (
                        <span className={`${table.narrow} ${tone}`}>{formatNumber(item.available)} in stock</span>
                      ) : null}
                    </td>
                    <td className={`${table.wide} ${table.number}`}>{formatPaise(item.unitPricePaise)}</td>
                    <td className={table.number}>{formatNumber(item.quantity)}</td>
                    {undecided ? (
                      <td className={`${table.wide} ${table.number} ${tone}`}>{formatNumber(item.available)}</td>
                    ) : null}
                    <td className={table.number}>{formatPaise(item.totalPaise)}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
          <div className={layout.totals}>
            <OrderTotals {...order} />
          </div>
        </section>

        <aside className={layout.aside}>
          <h2>Delivery</h2>
          <dl>
            <dt>From</dt>
            <dd>
              {warehouse.name} <span className={table.code}>{warehouse.code}</span>
            </dd>
            <dt>Customer</dt>
            <dd>
              {can(context.role, "customers:manage") ? (
                <Link href={`/app/customers/${order.customerId}`} className={table.main}>
                  {customer.name}
                </Link>
              ) : (
                customer.name
              )}
              <span className={table.sub}>{customer.phone}</span>
            </dd>
            <dt>Ship to</dt>
            <dd>{formatAddress(customer.shippingAddress)}</dd>
            <dt>Bill to</dt>
            <dd>{formatAddress(customer.billingAddress)}</dd>
            {order.notes ? (
              <>
                <dt>Notes</dt>
                <dd className={layout.notes}>{order.notes}</dd>
              </>
            ) : null}
          </dl>
        </aside>
      </div>

      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>History</h2>
        </div>
        <table className={table.table}>
          <thead>
            <tr>
              <th scope="col">Change</th>
              <th scope="col" className={table.wide}>
                Status
              </th>
              <th scope="col" className={table.wide}>
                By
              </th>
              <th scope="col">When</th>
            </tr>
          </thead>
          <tbody>
            {order.timeline.toReversed().map((event) => (
              <tr key={event.at}>
                <td>
                  <span className={table.main}>{ACTION_LABELS[event.action]}</span>
                  {event.reason ? <span className={table.sub}>{event.reason}</span> : null}
                  <span className={table.narrow}>{event.user}</span>
                </td>
                <td className={`${table.wide} ${table.quiet}`}>
                  {event.from ? `${STATUS_LABELS[event.from]} → ` : ""}
                  {STATUS_LABELS[event.to]}
                </td>
                <td className={table.wide}>{event.user}</td>
                <td className={table.quiet}>
                  <time dateTime={event.at}>{formatDateTime(event.at)}</time>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </>
  );
}
