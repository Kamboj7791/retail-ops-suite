"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { LuX } from "react-icons/lu";
import { Field, FormMessage } from "@/components/suite/field";
import form from "@/components/suite/form.module.scss";
import { SearchPicker } from "@/components/suite/search-picker";
import table from "@/components/suite/table.module.scss";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ApiError, getJson, sendJson } from "@/lib/api-client";
import { formatNumber, formatPaise, formatPercent, parsePercent, readWholeNumber } from "@/lib/format";
import { MAX_DISCOUNT_BPS, MAX_ITEMS, priceLine, sumLines } from "@/lib/pricing";
import { useRequestKey } from "@/lib/use-request-key";
import { useSave } from "@/lib/use-save";
import styles from "./order-editor.module.scss";
import { OrderTotals } from "./order-totals";

type Customer = { id: string; name: string; code: string };
type Item = { productId: string; sku: string; name: string; unitPricePaise: number; taxRateBps: number; quantity: number };
type Line = Omit<Item, "quantity"> & { quantity: string };
type Draft = {
  id: string;
  number: string;
  version: number;
  customer: Customer;
  warehouseId: string;
  discountBps: number;
  notes: string;
  items: Item[];
};
type Props = { draft?: Draft; customer?: Customer; warehouses: { id: string; name: string }[] };

type FoundProduct = { id: string; sku: string; name: string; pricePaise: number; taxRateBps: number };

const findCustomers = async (text: string, signal: AbortSignal) => {
  const { customers } = await getJson<{ customers: (Customer & { city: string })[] }>(
    `/api/v1/customers?q=${encodeURIComponent(text)}`,
    signal,
  );
  return customers.map((customer) => ({
    ...customer,
    title: customer.name,
    detail: `${customer.code}, ${customer.city}`,
  }));
};

const findProducts = async (text: string, signal: AbortSignal) => {
  const { products } = await getJson<{ products: FoundProduct[] }>(
    `/api/v1/products?q=${encodeURIComponent(text)}`,
    signal,
  );
  return products.map((product) => ({
    ...product,
    title: product.name,
    detail: `${product.sku}, ${formatPaise(product.pricePaise)}`,
  }));
};

/** Creates an order, or edits the draft given. Only ids, quantities, discount and notes are sent. */
export function OrderEditor({ draft, customer: givenCustomer, warehouses }: Props) {
  const router = useRouter();
  const { pending, message, fields, save } = useSave();
  const requestKey = useRequestKey();
  const [customer, setCustomer] = useState(draft?.customer ?? givenCustomer);
  const [warehouseId, setWarehouseId] = useState(draft?.warehouseId ?? warehouses[0]?.id ?? "");
  const [lines, setLines] = useState<Line[]>(
    draft?.items.map((item) => ({ ...item, quantity: String(item.quantity) })) ?? [],
  );
  const [discount, setDiscount] = useState(String((draft?.discountBps ?? 0) / 100));
  const [notes, setNotes] = useState(draft?.notes ?? "");
  const stock = useStock(warehouseId, lines.map(({ productId }) => productId));

  const parsedDiscount = parsePercent(discount);
  const discountBps = Math.min(parsedDiscount ?? 0, MAX_DISCOUNT_BPS);
  // The server calculates again with the same function; only its result is saved.
  const amounts = lines.map((line) => priceLine({ ...line, quantity: readWholeNumber(line.quantity) ?? 0 }, discountBps));

  const changeQuantity = (productId: string, quantity: string) =>
    setLines(lines.map((line) => (line.productId === productId ? { ...line, quantity } : line)));

  function addProduct({ id, sku, name, pricePaise, taxRateBps }: FoundProduct) {
    const existing = lines.find(({ productId }) => productId === id);
    if (existing) changeQuantity(id, String((readWholeNumber(existing.quantity) ?? 0) + 1));
    else setLines([...lines, { productId: id, sku, name, unitPricePaise: pricePaise, taxRateBps, quantity: "1" }]);
  }

  function submit() {
    save(async () => {
      if (!customer) throw new ApiError("Some fields are invalid.", { customerId: "Choose a customer." });
      const body = {
        ...(draft && { version: draft.version }),
        customerId: customer.id,
        warehouseId,
        items: lines.map(({ productId, quantity }) => ({ productId, quantity: readWholeNumber(quantity) })),
        discountBps: parsedDiscount,
        notes,
      };
      const options = { idempotencyKey: requestKey(body) };
      const { id } = draft
        ? await sendJson<{ id: string }>("PATCH", `/api/v1/orders/${draft.id}`, body, options)
        : await sendJson<{ id: string }>("POST", "/api/v1/orders", body, options);
      router.push(`/app/orders/${id}`);
      router.refresh();
    });
  }

  return (
    <form
      className={styles.editor}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <FormMessage>{message}</FormMessage>
      <div className={form.pair}>
        <Field name="customerId" label="Customer" error={fields.customerId}>
          {(control) =>
            customer ? (
              <div className={styles.chosen}>
                <span>
                  {customer.name} <span className={table.code}>{customer.code}</span>
                </span>
                <Button variant="ghost" size="sm" onClick={() => setCustomer(undefined)}>
                  Change
                </Button>
              </div>
            ) : (
              <SearchPicker
                id={control.id}
                invalid={control["aria-invalid"]}
                placeholder="Search by name, code or city"
                search={findCustomers}
                onPick={setCustomer}
              />
            )
          }
        </Field>
        <Field name="warehouseId" label="Fulfil from" error={fields.warehouseId}>
          {(control) => (
            <select {...control} value={warehouseId} onChange={(event) => setWarehouseId(event.target.value)}>
              {warehouses.map(({ id, name }) => (
                <option key={id} value={id}>
                  {name}
                </option>
              ))}
            </select>
          )}
        </Field>
      </div>

      <section>
        <Field name="products" label="Products" error={fields.items}>
          {(control) =>
            lines.length < MAX_ITEMS ? (
              <SearchPicker
                id={control.id}
                invalid={control["aria-invalid"]}
                placeholder="Add a product by name or SKU"
                search={findProducts}
                onPick={addProduct}
              />
            ) : (
              <p className={form.hint}>An order can have at most {MAX_ITEMS} products.</p>
            )
          }
        </Field>
        {lines.length > 0 ? (
          <table className={table.table}>
            <thead>
              <tr>
                <th scope="col">Product</th>
                <th scope="col" className={`${table.wide} ${table.number}`}>
                  Price
                </th>
                <th scope="col" className={`${table.wide} ${table.number}`}>
                  In stock
                </th>
                <th scope="col" className={table.number}>
                  Quantity
                </th>
                <th scope="col" className={`${table.wide} ${table.number}`}>
                  With GST
                </th>
                <th scope="col">
                  <span className="sr-only">Remove</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {lines.map((line, index) => {
                const available = stock[line.productId];
                const short = available !== undefined && (readWholeNumber(line.quantity) ?? 0) > available;
                const error = fields[`items.${index}.quantity`];
                return (
                  <tr key={line.productId}>
                    <td>
                      <span className={table.main}>{line.name}</span>
                      <span className={table.sub}>
                        <span className={table.code}>{line.sku}</span>, {formatPercent(line.taxRateBps)} GST
                      </span>
                      <span className={`${table.narrow} ${short ? table.warning : ""}`}>
                        {formatPaise(line.unitPricePaise)}, {available === undefined ? "…" : formatNumber(available)} in stock
                      </span>
                      {error ? <span className={form.error}>{error}</span> : null}
                    </td>
                    <td className={`${table.wide} ${table.number}`}>{formatPaise(line.unitPricePaise)}</td>
                    <td className={`${table.wide} ${table.number} ${short ? table.warning : ""}`}>
                      {available === undefined ? "…" : formatNumber(available)}
                    </td>
                    <td className={table.number}>
                      <Input
                        className={styles.quantity}
                        aria-label={`Quantity of ${line.name}`}
                        aria-invalid={error ? true : undefined}
                        inputMode="numeric"
                        autoComplete="off"
                        value={line.quantity}
                        onChange={(event) => changeQuantity(line.productId, event.target.value)}
                      />
                    </td>
                    <td className={`${table.wide} ${table.number}`}>{formatPaise(amounts[index]!.totalPaise)}</td>
                    <td className={table.number}>
                      <Button
                        variant="ghost"
                        size="icon"
                        aria-label={`Remove ${line.name}`}
                        onClick={() => setLines(lines.filter(({ productId }) => productId !== line.productId))}
                      >
                        <LuX />
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        ) : null}
      </section>

      <div className={styles.end}>
        <div className={form.form}>
          <Field
            name="discountBps"
            label="Discount in percent"
            hint={`On the whole order, before GST. At most ${MAX_DISCOUNT_BPS / 100}.`}
            error={fields.discountBps}
          >
            {(control) => (
              <Input {...control} inputMode="decimal" autoComplete="off" value={discount} onChange={(event) => setDiscount(event.target.value)} />
            )}
          </Field>
          <Field name="notes" label="Notes (optional)" hint="Visible to everyone who can see the order." error={fields.notes}>
            {(control) => <textarea {...control} maxLength={1000} value={notes} onChange={(event) => setNotes(event.target.value)} />}
          </Field>
        </div>
        <OrderTotals {...sumLines(amounts)} discountBps={discountBps} />
      </div>

      <div className={form.actions}>
        <Link href={draft ? `/app/orders/${draft.id}` : "/app/orders"} className={buttonVariants({ variant: "outline" })}>
          Cancel
        </Link>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save draft"}
        </Button>
      </div>
    </form>
  );
}

/** Units free to sell per product. Only a guide: approval checks the stock again. */
function useStock(warehouseId: string, productIds: string[]): Record<string, number> {
  const [stock, setStock] = useState<{ warehouseId: string; available: Record<string, number> }>();
  const products = productIds.join();

  useEffect(() => {
    if (!warehouseId || !products) return;
    const controller = new AbortController();
    getJson<{ available: Record<string, number> }>(
      `/api/v1/inventory/availability?warehouse=${warehouseId}&products=${products}`,
      controller.signal,
    )
      .then(({ available }) => setStock({ warehouseId, available }))
      // The column keeps showing "…"; the order can be saved without it.
      .catch(() => {});
    return () => controller.abort();
  }, [warehouseId, products]);

  // Never show one warehouse's stock under another's name.
  return stock?.warehouseId === warehouseId ? stock.available : {};
}
