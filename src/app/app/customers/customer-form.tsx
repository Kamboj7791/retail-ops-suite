"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { Field, FormMessage } from "@/components/suite/field";
import styles from "@/components/suite/form.module.scss";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sendJson } from "@/lib/api-client";
import { type Address, formatAddress } from "@/lib/customers";
import { useSave } from "@/lib/use-save";

type CustomerValues = {
  id: string;
  code: string;
  name: string;
  email: string;
  phone: string;
  billingAddress: Address;
  shippingAddress: Address;
};

/** Creates a customer, or edits the one given. */
export function CustomerForm({ customer }: { customer?: CustomerValues }) {
  const router = useRouter();
  const { pending, message, fields, save } = useSave();
  const [sameAddress, setSameAddress] = useState(
    !customer || formatAddress(customer.billingAddress) === formatAddress(customer.shippingAddress),
  );

  function submit(form: FormData) {
    save(async () => {
      const text = (name: string) => String(form.get(name) ?? "");
      const address = (name: string): Address => ({
        line1: text(`${name}.line1`),
        line2: text(`${name}.line2`),
        city: text(`${name}.city`),
        state: text(`${name}.state`),
        pincode: text(`${name}.pincode`),
      });
      const billingAddress = address("billingAddress");
      const body = {
        code: text("code"),
        name: text("name"),
        email: text("email"),
        phone: text("phone"),
        billingAddress,
        shippingAddress: sameAddress ? billingAddress : address("shippingAddress"),
      };
      const { id } = customer
        ? await sendJson<{ id: string }>("PATCH", `/api/v1/customers/${customer.id}`, body)
        : await sendJson<{ id: string }>("POST", "/api/v1/customers", body);
      router.push(`/app/customers/${id}`);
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
      <div className={styles.pair}>
        <Field name="name" label="Store name" error={fields.name}>
          {(control) => <Input {...control} defaultValue={customer?.name} maxLength={120} autoComplete="off" />}
        </Field>
        <Field name="code" label="Customer code" hint="Unique in your company. Saved in capitals." error={fields.code}>
          {(control) => <Input {...control} defaultValue={customer?.code} maxLength={32} autoComplete="off" />}
        </Field>
        <Field name="email" label="Email" error={fields.email}>
          {(control) => <Input {...control} type="email" defaultValue={customer?.email} autoComplete="off" />}
        </Field>
        <Field name="phone" label="Phone" hint="10 digits." error={fields.phone}>
          {(control) => <Input {...control} type="tel" defaultValue={customer?.phone} autoComplete="off" />}
        </Field>
      </div>
      <AddressFields name="billingAddress" title="Billing address" address={customer?.billingAddress} fields={fields} />
      <label className={styles.check}>
        <input type="checkbox" checked={sameAddress} onChange={(event) => setSameAddress(event.target.checked)} />
        Ship to the billing address
      </label>
      {sameAddress ? null : (
        <AddressFields
          name="shippingAddress"
          title="Shipping address"
          address={customer?.shippingAddress}
          fields={fields}
        />
      )}
      <div className={styles.actions}>
        <Link
          href={customer ? `/app/customers/${customer.id}` : "/app/customers"}
          className={buttonVariants({ variant: "outline" })}
        >
          Cancel
        </Link>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : customer ? "Save changes" : "Add customer"}
        </Button>
      </div>
    </form>
  );
}

const PARTS: [part: keyof Address, label: string, maxLength: number][] = [
  ["line1", "Address", 120],
  ["line2", "Area (optional)", 120],
  ["city", "City", 80],
  ["state", "State", 80],
  ["pincode", "PIN code", 6],
];

type AddressFieldsProps = { name: string; title: string; address?: Address; fields: Record<string, string> };

function AddressFields({ name, title, address, fields }: AddressFieldsProps) {
  return (
    <fieldset className={styles.group}>
      <legend>{title}</legend>
      <div className={styles.pair}>
        {PARTS.map(([part, label, maxLength]) => (
          <Field key={part} name={`${name}.${part}`} label={label} error={fields[`${name}.${part}`]}>
            {(control) => (
              <Input
                {...control}
                defaultValue={address?.[part]}
                maxLength={maxLength}
                inputMode={part === "pincode" ? "numeric" : undefined}
                autoComplete="off"
              />
            )}
          </Field>
        ))}
      </div>
    </fieldset>
  );
}
