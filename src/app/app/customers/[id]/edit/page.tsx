import type { Metadata } from "next";
import { notFound } from "next/navigation";
import styles from "@/components/suite/page.module.scss";
import { requirePageContext } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";
import { orNotFound } from "@/server/http/or-not-found";
import { getCustomer } from "@/server/modules/customers/service";
import { CustomerForm } from "../../customer-form";

export const metadata: Metadata = { title: "Edit customer" };

export default async function EditCustomerPage({ params }: { params: Promise<{ id: string }> }) {
  const context = await requirePageContext();
  if (!can(context.role, "customers:manage")) notFound();
  const customer = await orNotFound(getCustomer(context, (await params).id));
  return (
    <div className={styles.formPage}>
      <h1 className={styles.title}>Edit {customer.name}</h1>
      <p className={styles.lede}>Orders that were already submitted keep the details they were submitted with.</p>
      <CustomerForm customer={customer} />
    </div>
  );
}
