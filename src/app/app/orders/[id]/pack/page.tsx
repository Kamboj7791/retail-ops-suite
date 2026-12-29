import type { Metadata } from "next";
import Link from "next/link";
import { redirect } from "next/navigation";
import styles from "@/components/suite/page.module.scss";
import { requirePageContext } from "@/server/auth/context";
import { orNotFound } from "@/server/http/or-not-found";
import { getOrder } from "@/server/modules/orders/queries";
import { PackForm } from "./pack-form";

export const metadata: Metadata = { title: "Pack order" };

export default async function PackPage({ params }: { params: Promise<{ id: string }> }) {
  const context = await requirePageContext();
  const order = await orNotFound(getOrder(context, (await params).id));
  // Packed in the meantime, cancelled, or not this person's job.
  if (!order.actions.includes("PACK")) redirect(`/app/orders/${order.id}`);

  return (
    <div className={styles.formPage}>
      <Link href={`/app/orders/${order.id}`} className={styles.back}>
        {order.number}
      </Link>
      <h1 className={styles.title}>Pack {order.number}</h1>
      <p className={styles.lede}>
        For {order.customer.name}, from {order.warehouse.name}. Tick each product as you pick it, and enter what you
        counted. An order leaves complete or not at all.
      </p>
      <PackForm
        id={order.id}
        version={order.version}
        items={order.items.map(({ productId, sku, name, quantity }) => ({ productId, sku, name, quantity }))}
      />
    </div>
  );
}
