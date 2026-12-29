import type { Metadata } from "next";
import { notFound } from "next/navigation";
import styles from "@/components/suite/page.module.scss";
import { requirePageContext } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";
import { orNotFound } from "@/server/http/or-not-found";
import type { SearchParams } from "@/server/http/read-query";
import { getCustomer } from "@/server/modules/customers/service";
import { listWarehouses } from "@/server/modules/warehouses/service";
import { OrderEditor } from "../order-editor";

export const metadata: Metadata = { title: "New order" };

export default async function NewOrderPage({ searchParams }: { searchParams: SearchParams }) {
  const context = await requirePageContext();
  if (!can(context.role, "orders:write-own")) notFound();
  const { customer: customerId } = await searchParams;
  const customer = typeof customerId === "string" ? await orNotFound(getCustomer(context, customerId)) : undefined;
  const warehouses = (await listWarehouses(context)).filter(({ active }) => active);

  return (
    <>
      <h1 className={styles.title}>New order</h1>
      <p className={styles.lede}>It is saved as a draft first. Submit it from the next page when it is ready.</p>
      {warehouses.length === 0 ? (
        <p className={styles.note}>Orders are fulfilled from a warehouse, and there is no active one yet.</p>
      ) : (
        <OrderEditor
          customer={customer && { id: customer.id, name: customer.name, code: customer.code }}
          warehouses={warehouses.map(({ id, name }) => ({ id, name }))}
        />
      )}
    </>
  );
}
