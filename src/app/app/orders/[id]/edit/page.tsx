import type { Metadata } from "next";
import { notFound } from "next/navigation";
import styles from "@/components/suite/page.module.scss";
import { requirePageContext } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";
import { orNotFound } from "@/server/http/or-not-found";
import { getDraft } from "@/server/modules/orders/queries";
import { listWarehouses } from "@/server/modules/warehouses/service";
import { OrderEditor } from "../../order-editor";

export const metadata: Metadata = { title: "Edit order" };

export default async function EditOrderPage({ params }: { params: Promise<{ id: string }> }) {
  const context = await requirePageContext();
  if (!can(context.role, "orders:write-own")) notFound();
  const draft = await orNotFound(getDraft(context, (await params).id));
  const warehouses = (await listWarehouses(context)).filter(({ id, active }) => active || id === draft.warehouseId);

  return (
    <>
      <h1 className={styles.title}>Edit {draft.number}</h1>
      <p className={styles.lede}>Prices and GST rates are today&apos;s, and are saved with the draft.</p>
      <OrderEditor draft={draft} warehouses={warehouses.map(({ id, name }) => ({ id, name }))} />
    </>
  );
}
