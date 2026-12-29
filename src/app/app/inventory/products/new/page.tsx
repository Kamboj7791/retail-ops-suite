import type { Metadata } from "next";
import { notFound } from "next/navigation";
import styles from "@/components/suite/page.module.scss";
import { requirePageContext } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";
import { listCategories } from "@/server/modules/products/service";
import { ProductForm } from "../product-form";

export const metadata: Metadata = { title: "Add product" };

export default async function NewProductPage() {
  const context = await requirePageContext();
  if (!can(context.role, "products:manage")) notFound();

  return (
    <div className={styles.formPage}>
      <h1 className={styles.title}>Add product</h1>
      <p className={styles.lede}>It starts with no stock. Record deliveries on the product&apos;s page.</p>
      <ProductForm categories={await listCategories(context)} />
    </div>
  );
}
