"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { Field, FormMessage } from "@/components/suite/field";
import styles from "@/components/suite/form.module.scss";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, sendJson } from "@/lib/api-client";
import { paiseToInput, parsePercent, parseRupees, readWholeNumber } from "@/lib/format";
import { DEFAULT_TAX_BPS } from "@/lib/pricing";
import { useSave } from "@/lib/use-save";

type ProductValues = {
  id: string;
  sku: string;
  name: string;
  description: string;
  category: string;
  pricePaise: number;
  taxRateBps: number;
  reorderLevel: number;
};

/** Creates a product, or edits the one given. */
export function ProductForm({ product, categories }: { product?: ProductValues; categories: string[] }) {
  const router = useRouter();
  const { pending, message, fields, save } = useSave();
  const productsPath = "/app/inventory/products";

  function submit(form: FormData) {
    save(async () => {
      const text = (name: string) => String(form.get(name) ?? "");
      const pricePaise = parseRupees(text("pricePaise"));
      if (pricePaise === null) {
        throw new ApiError("Some fields are invalid.", { pricePaise: "Enter an amount such as 1299.50." });
      }
      const body = {
        sku: text("sku"),
        name: text("name"),
        description: text("description"),
        category: text("category"),
        pricePaise,
        taxRateBps: parsePercent(text("taxRateBps")),
        reorderLevel: readWholeNumber(text("reorderLevel")),
      };
      const { id } = product
        ? await sendJson<{ id: string }>("PATCH", `/api/v1/products/${product.id}`, body)
        : await sendJson<{ id: string }>("POST", "/api/v1/products", body);
      router.push(`${productsPath}/${id}`);
      router.refresh();
    });
  }

  return (
    <form
      className={styles.form}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit(new FormData(event.currentTarget));
      }}
    >
      <FormMessage>{message}</FormMessage>
      <Field name="name" label="Name" error={fields.name}>
        {(control) => <Input {...control} defaultValue={product?.name} maxLength={120} autoComplete="off" />}
      </Field>
      <div className={styles.pair}>
        <Field name="sku" label="SKU" hint="Unique in your company. Saved in capitals." error={fields.sku}>
          {(control) => <Input {...control} defaultValue={product?.sku} maxLength={32} autoComplete="off" />}
        </Field>
        <Field name="category" label="Category" hint="Pick one or type a new one." error={fields.category}>
          {(control) => <Input {...control} defaultValue={product?.category} maxLength={60} list="categories" />}
        </Field>
        <datalist id="categories">
          {categories.map((category) => (
            <option key={category} value={category} />
          ))}
        </datalist>
        <Field name="pricePaise" label="Price in rupees" hint="Without GST." error={fields.pricePaise}>
          {(control) => (
            <Input {...control} defaultValue={product && paiseToInput(product.pricePaise)} inputMode="decimal" />
          )}
        </Field>
        <Field name="taxRateBps" label="GST rate in percent" error={fields.taxRateBps}>
          {(control) => (
            <Input {...control} defaultValue={(product?.taxRateBps ?? DEFAULT_TAX_BPS) / 100} inputMode="decimal" />
          )}
        </Field>
        <Field
          name="reorderLevel"
          label="Reorder level"
          hint="Counts as low when all warehouses together hold this many or fewer."
          error={fields.reorderLevel}
        >
          {(control) => <Input {...control} defaultValue={product?.reorderLevel} inputMode="numeric" />}
        </Field>
      </div>
      <Field name="description" label="Description (optional)" error={fields.description}>
        {(control) => <textarea {...control} defaultValue={product?.description} maxLength={2000} />}
      </Field>
      <div className={styles.actions}>
        <Link
          href={product ? `${productsPath}/${product.id}` : productsPath}
          className={buttonVariants({ variant: "outline" })}
        >
          Cancel
        </Link>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : product ? "Save changes" : "Add product"}
        </Button>
      </div>
    </form>
  );
}
