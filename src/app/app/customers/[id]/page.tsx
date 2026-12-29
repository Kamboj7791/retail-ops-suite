import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Badge } from "@/components/suite/badge";
import styles from "@/components/suite/page.module.scss";
import { StatusToggle } from "@/components/suite/status-toggle";
import table from "@/components/suite/table.module.scss";
import { buttonVariants } from "@/components/ui/button";
import { formatAddress } from "@/lib/customers";
import { requirePageContext } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";
import { orNotFound } from "@/server/http/or-not-found";
import { getCustomer } from "@/server/modules/customers/service";
import { listOrders } from "@/server/modules/orders/queries";
import { listOrdersSchema } from "@/server/modules/orders/schema";
import { OrdersTable } from "../../orders/orders-table";

export const metadata: Metadata = { title: "Customer" };

export default async function CustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const context = await requirePageContext();
  if (!can(context.role, "customers:manage")) notFound();
  const customer = await orNotFound(getCustomer(context, (await params).id));
  const { orders, total } = await listOrders(context, listOrdersSchema.parse({ customer: customer.id }));
  const archived = customer.status === "ARCHIVED";

  return (
    <>
      <Link href="/app/customers" className={styles.back}>
        Customers
      </Link>
      <div className={styles.header}>
        <div>
          <h1 className={styles.title}>{customer.name}</h1>
          <p className={styles.facts}>
            <span className={table.code}>{customer.code}</span>
            <Badge tone={archived ? "neutral" : "positive"}>{archived ? "Archived" : "Active"}</Badge>
          </p>
        </div>
        <div className={styles.headerActions}>
          <StatusToggle path={`/api/v1/customers/${customer.id}`} archived={archived} />
          <Link href={`/app/customers/${customer.id}/edit`} className={buttonVariants({ variant: "outline" })}>
            Edit
          </Link>
          {archived ? null : (
            <Link href={`/app/orders/new?customer=${customer.id}`} className={buttonVariants()}>
              New order
            </Link>
          )}
        </div>
      </div>
      <dl className={styles.details}>
        <div>
          <dt>Email</dt>
          <dd>{customer.email}</dd>
        </div>
        <div>
          <dt>Phone</dt>
          <dd>{customer.phone}</dd>
        </div>
        <div>
          <dt>Billing address</dt>
          <dd>{formatAddress(customer.billingAddress)}</dd>
        </div>
        <div>
          <dt>Shipping address</dt>
          <dd>{formatAddress(customer.shippingAddress)}</dd>
        </div>
      </dl>
      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>Orders</h2>
          {total > orders.length ? <Link href={`/app/orders?customer=${customer.id}`}>All {total} orders</Link> : null}
        </div>
        {orders.length === 0 ? (
          <p className={table.empty}>This customer has no orders yet.</p>
        ) : (
          <OrdersTable orders={orders} hideCustomer />
        )}
      </section>
    </>
  );
}
