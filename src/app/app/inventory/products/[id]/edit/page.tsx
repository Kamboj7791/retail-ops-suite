import type { Metadata } from "next";
import { notFound } from "next/navigation";
import styles from "@/components/suite/page.module.scss";
import { requirePageContext } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";
import { orNotFound } from "@/server/http/or-not-found";
import { getProduct, listCategories } from "@/server/modules/products/service";
import { ProductForm } from "../../product-form";

export const metadata: Metadata = { title: "Edit product" };

export default async function EditProductPage({ params }: { params: Promise<{ id: string }> }) {
  const context = await requirePageContext();
  if (!can(context.role, "products:manage")) notFound();
  const { id, sku, name, description, category, pricePaise, taxRateBps, reorderLevel } = await orNotFound(getProduct(context, (await params).id));

  return (
    <div className={styles.formPage}>
      <h1 className={styles.title}>Edit {name}</h1>
      <ProductForm
        product={{ id, sku, name, description, category, pricePaise, taxRateBps, reorderLevel }}
        categories={await listCategories(context)}
      />
    </div>
  );
}
