import type { Metadata } from "next";
import { notFound } from "next/navigation";
import styles from "@/components/suite/page.module.scss";
import { requirePageContext } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";
import { CustomerForm } from "../customer-form";

export const metadata: Metadata = { title: "Add customer" };

export default async function NewCustomerPage() {
  const context = await requirePageContext();
  if (!can(context.role, "customers:manage")) notFound();
  return (
    <div className={styles.formPage}>
      <h1 className={styles.title}>Add customer</h1>
      <CustomerForm />
    </div>
  );
}
