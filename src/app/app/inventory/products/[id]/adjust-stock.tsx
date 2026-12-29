"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Dialog } from "@/components/suite/dialog";
import { Field, FormMessage } from "@/components/suite/field";
import form from "@/components/suite/form.module.scss";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sendJson } from "@/lib/api-client";
import { formatNumber, readWholeNumber } from "@/lib/format";
import { ADJUSTMENT_TYPES, ADJUSTMENTS, type AdjustmentType } from "@/lib/inventory";
import { useRequestKey } from "@/lib/use-request-key";
import { useSave } from "@/lib/use-save";
import styles from "./adjust-stock.module.scss";

type Warehouse = { warehouseId: string; name: string; available: number };
type Props = { productId: string; productName: string; warehouse: Warehouse };

export function AdjustStock(props: Props) {
  return (
    <Dialog
      title="Adjust stock"
      trigger={{ variant: "outline", size: "sm", children: "Adjust", "aria-label": `Adjust stock in ${props.warehouse.name}` }}
    >
      {(close) => <AdjustForm {...props} close={close} />}
    </Dialog>
  );
}

function AdjustForm({ productId, productName, warehouse, close }: Props & { close: () => void }) {
  const router = useRouter();
  const { pending, message, fields, save } = useSave();
  const [type, setType] = useState<AdjustmentType>("RECEIPT");
  const [quantity, setQuantity] = useState("");
  const [reason, setReason] = useState("");
  const requestKey = useRequestKey();

  const units = readWholeNumber(quantity);
  const after = units === null ? null : warehouse.available + ADJUSTMENTS[type].direction * units;

  function submit() {
    save(async () => {
      const body = { productId, warehouseId: warehouse.warehouseId, type, quantity: units, reason };
      try {
        await sendJson("POST", "/api/v1/stock-adjustments", body, { idempotencyKey: requestKey(body) });
        close();
      } finally {
        // Also after a failure: someone else may have changed the stock meanwhile.
        router.refresh();
      }
    });
  }

  return (
    <form
      className={form.form}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        submit();
      }}
    >
      <p className={styles.subject}>
        {productName} at {warehouse.name}
      </p>
      <FormMessage>{message}</FormMessage>
      <div className={form.pair}>
        <Field name="type" label="What happened" error={fields.type}>
          {(control) => (
            <select {...control} value={type} onChange={(event) => setType(event.target.value as AdjustmentType)}>
              {ADJUSTMENT_TYPES.map((option) => (
                <option key={option} value={option}>
                  {ADJUSTMENTS[option].label}
                </option>
              ))}
            </select>
          )}
        </Field>
        <Field name="quantity" label="Units" error={fields.quantity}>
          {(control) => (
            <Input {...control} value={quantity} inputMode="numeric" autoComplete="off" onChange={(event) => setQuantity(event.target.value)} />
          )}
        </Field>
      </div>
      <Field name="reason" label="Reason" hint="Kept in the history with your name." error={fields.reason}>
        {(control) => <Input {...control} value={reason} maxLength={200} autoComplete="off" onChange={(event) => setReason(event.target.value)} />}
      </Field>
      <p className={styles.result} data-impossible={after !== null && after < 0}>
        <span>Available after this change</span>
        <span>
          {formatNumber(warehouse.available)} → {after === null ? "…" : after < 0 ? "not enough stock" : formatNumber(after)}
        </span>
      </p>
      <div className={form.actions}>
        <Button variant="outline" onClick={close}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Save adjustment"}
        </Button>
      </div>
    </form>
  );
}
