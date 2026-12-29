"use client";

import { useRouter } from "next/navigation";
import { Dialog } from "@/components/suite/dialog";
import { Field, FormMessage } from "@/components/suite/field";
import styles from "@/components/suite/form.module.scss";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sendJson } from "@/lib/api-client";
import { useSave } from "@/lib/use-save";

type Warehouse = { id: string; code: string; name: string; city: string; address: string; active: boolean };

/** Adds a warehouse, or edits the one given. */
export function WarehouseDialog({ warehouse }: { warehouse?: Warehouse }) {
  return (
    <Dialog
      title={warehouse ? "Edit warehouse" : "Add warehouse"}
      trigger={
        warehouse
          ? { variant: "outline", size: "sm", children: "Edit", "aria-label": `Edit ${warehouse.name}` }
          : { children: "Add warehouse" }
      }
    >
      {(close) => <WarehouseForm warehouse={warehouse} close={close} />}
    </Dialog>
  );
}

function WarehouseForm({ warehouse, close }: { warehouse?: Warehouse; close: () => void }) {
  const router = useRouter();
  const { pending, message, fields, save } = useSave();

  function submit(form: FormData) {
    save(async () => {
      const { status, ...details } = Object.fromEntries(form);
      if (warehouse) {
        await sendJson("PATCH", `/api/v1/warehouses/${warehouse.id}`, { ...details, active: status === "active" });
      } else {
        await sendJson("POST", "/api/v1/warehouses", details);
      }
      close();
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
        {(control) => <Input {...control} defaultValue={warehouse?.name} maxLength={120} autoComplete="off" />}
      </Field>
      <div className={styles.pair}>
        <Field name="code" label="Code" hint="Short and unique, such as PUN-01." error={fields.code}>
          {(control) => <Input {...control} defaultValue={warehouse?.code} maxLength={32} autoComplete="off" />}
        </Field>
        <Field name="city" label="City" error={fields.city}>
          {(control) => <Input {...control} defaultValue={warehouse?.city} maxLength={80} autoComplete="off" />}
        </Field>
      </div>
      <Field name="address" label="Address" error={fields.address}>
        {(control) => <Input {...control} defaultValue={warehouse?.address} maxLength={300} autoComplete="off" />}
      </Field>
      {warehouse ? (
        <Field name="status" label="Status" hint="Only an empty warehouse can be made inactive.">
          {(control) => (
            <select {...control} defaultValue={warehouse.active ? "active" : "inactive"}>
              <option value="active">Active</option>
              <option value="inactive">Inactive</option>
            </select>
          )}
        </Field>
      ) : null}
      <div className={styles.actions}>
        <Button variant="outline" onClick={close}>
          Cancel
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : warehouse ? "Save changes" : "Add warehouse"}
        </Button>
      </div>
    </form>
  );
}
