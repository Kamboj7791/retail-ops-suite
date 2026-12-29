"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { FormMessage } from "@/components/suite/field";
import form from "@/components/suite/form.module.scss";
import table from "@/components/suite/table.module.scss";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatNumber, readWholeNumber } from "@/lib/format";
import type { ProductQuantity } from "@/lib/orders";
import { useOrderAction } from "../order-actions";

type Props = { id: string; version: number; items: (ProductQuantity & { sku: string; name: string })[] };

/** The ticks only help the person picking. The server compares the counts with the order. */
export function PackForm({ id, version, items }: Props) {
  const router = useRouter();
  const { pending, message, perform } = useOrderAction({ id, version });

  function submit(data: FormData) {
    const counted = items.map(({ productId }) => ({
      productId,
      quantity: readWholeNumber(String(data.get(productId) ?? "")),
    }));
    perform("PACK", { items: counted }, () => router.push(`/app/orders/${id}`));
  }

  return (
    <form
      className={form.form}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit(new FormData(event.currentTarget));
      }}
    >
      <FormMessage>{message}</FormMessage>
      <table className={table.table}>
        <thead>
          <tr>
            <th scope="col">Product</th>
            <th scope="col" className={table.number}>
              Ordered
            </th>
            <th scope="col" className={table.number}>
              Counted
            </th>
          </tr>
        </thead>
        <tbody>
          {items.map(({ productId, sku, name, quantity }) => (
            <tr key={productId}>
              <td>
                <label className={form.check}>
                  <input type="checkbox" />
                  <span>
                    <span className={table.main}>{name}</span>
                    <span className={`${table.sub} ${table.code}`}>{sku}</span>
                  </span>
                </label>
              </td>
              <td className={table.number}>{formatNumber(quantity)}</td>
              <td className={table.number}>
                <Input
                  name={productId}
                  className={form.count}
                  aria-label={`Counted units of ${name}`}
                  inputMode="numeric"
                  autoComplete="off"
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <p className={form.hint}>Units damaged or missing? Go back and choose Report a problem.</p>
      <div className={form.actions}>
        <Link href={`/app/orders/${id}`} className={buttonVariants({ variant: "outline" })}>
          Go back
        </Link>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Confirm packed"}
        </Button>
      </div>
    </form>
  );
}
