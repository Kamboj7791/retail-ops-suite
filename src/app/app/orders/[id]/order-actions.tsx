"use client";

import { useRouter } from "next/navigation";
import Link from "next/link";
import type { ReactNode } from "react";
import { Dialog } from "@/components/suite/dialog";
import { Field, FormMessage } from "@/components/suite/field";
import form from "@/components/suite/form.module.scss";
import page from "@/components/suite/page.module.scss";
import table from "@/components/suite/table.module.scss";
import { Button, buttonVariants } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { sendJson } from "@/lib/api-client";
import { formatNumber, readWholeNumber } from "@/lib/format";
import type { OrderAction, ProductQuantity } from "@/lib/orders";
import { useRequestKey } from "@/lib/use-request-key";
import { useSave } from "@/lib/use-save";

type Props = {
  id: string;
  version: number;
  /** What this user may do now. The server decides this, and checks it again. */
  actions: OrderAction[];
  items: (ProductQuantity & { name: string })[];
  holdsStock: boolean;
  /** Damaged or missing units, if someone reported any. */
  problem: ProductQuantity[] | null;
  /** The edit link, when there is one. */
  children?: ReactNode;
};

/** Sends one change of status and shows what the server says about it. */
export function useOrderAction({ id, version }: Pick<Props, "id" | "version">) {
  const router = useRouter();
  const requestKey = useRequestKey();
  const { pending, message, fields, save } = useSave();

  const perform = (action: OrderAction, input: object = {}, done?: () => void) =>
    save(async () => {
      const body = { version, ...input };
      const idempotencyKey = requestKey([action, body]);
      try {
        await sendJson("POST", `/api/v1/orders/${id}/${action.toLowerCase()}`, body, { idempotencyKey });
        done?.();
      } finally {
        // Also after a failure: someone else may have changed the order meanwhile.
        router.refresh();
      }
    });

  return { pending, message, fields, perform };
}

export function OrderActions({ children, ...order }: Props) {
  const { pending, message, perform } = useOrderAction(order);
  const has = (action: OrderAction) => order.actions.includes(action);

  return (
    <div className={page.actions}>
      <div className={page.headerActions}>
        {has("CANCEL") ? <ReasonDialog {...order} action="CANCEL" title="Cancel order" button="Cancel order" /> : null}
        {has("WITHDRAW") ? (
          <Button variant="outline" disabled={pending} onClick={() => perform("WITHDRAW")}>
            Withdraw to draft
          </Button>
        ) : null}
        {has("REPORT") ? <ReasonDialog {...order} action="REPORT" title="Report a problem" button="Report a problem" /> : null}
        {children}
        {has("REJECT") ? <ReasonDialog {...order} action="REJECT" title="Reject order" button="Reject" /> : null}
        {has("SUBMIT") ? (
          <Button disabled={pending} onClick={() => perform("SUBMIT")}>
            {pending ? "Submitting…" : "Submit for approval"}
          </Button>
        ) : null}
        {has("APPROVE") ? (
          <Button disabled={pending} onClick={() => perform("APPROVE")}>
            {pending ? "Approving…" : "Approve"}
          </Button>
        ) : null}
        {has("PACK") ? (
          <Link href={`/app/orders/${order.id}/pack`} className={buttonVariants()}>
            Pack
          </Link>
        ) : null}
        {has("DISPATCH") ? (
          <Dialog title="Dispatch order" trigger={{ children: "Dispatch" }}>
            {(close) => <DispatchForm {...order} close={close} />}
          </Dialog>
        ) : null}
        {has("DELIVER") ? (
          <Button disabled={pending} onClick={() => perform("DELIVER")}>
            {pending ? "Saving…" : "Mark delivered"}
          </Button>
        ) : null}
      </div>
      <FormMessage>{message}</FormMessage>
    </div>
  );
}

type ReasonAction = "CANCEL" | "REJECT" | "REPORT";

const REASON_HINTS: Record<ReasonAction, string> = {
  CANCEL: "Kept in the order history. This cannot be undone.",
  REJECT: "Kept in the order history. This cannot be undone.",
  REPORT: "Kept in the order history. The order stays approved until an admin decides.",
};

function ReasonDialog({ title, button, ...props }: Props & { action: ReasonAction; title: string; button: string }) {
  return (
    <Dialog title={title} trigger={{ variant: "outline", children: button }}>
      {(close) => <ReasonForm {...props} title={title} close={close} />}
    </Dialog>
  );
}

function ReasonForm({ action, title, close, ...order }: Props & { action: ReasonAction; title: string; close: () => void }) {
  const { pending, message, fields, perform } = useOrderAction(order);
  const asksForUnits = action === "REPORT" || (action === "CANCEL" && order.holdsStock);

  function submit(data: FormData) {
    const reason = String(data.get("reason") ?? "");
    const unusable = order.items.flatMap(({ productId }) => {
      const text = String(data.get(productId) ?? "").trim();
      return text === "" || text === "0" ? [] : [{ productId, quantity: readWholeNumber(text) }];
    });
    perform(action, { reason, ...(asksForUnits && { unusable }) }, close);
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
      {asksForUnits ? (
        <fieldset className={form.group}>
          <legend>Damaged or missing units</legend>
          <p className={form.hint}>
            {action === "CANCEL"
              ? "These leave stock for good. All other units become available again."
              : "Say how many units of this order cannot be packed."}
          </p>
          <table className={table.table}>
            <tbody>
              {order.items.map(({ productId, name, quantity }) => (
                <tr key={productId}>
                  <td>
                    <label htmlFor={productId} className={table.main}>
                      {name}
                    </label>
                    <span className={table.sub}>{formatNumber(quantity)} reserved</span>
                  </td>
                  <td className={table.number}>
                    <Input
                      id={productId}
                      name={productId}
                      className={form.count}
                      inputMode="numeric"
                      autoComplete="off"
                      defaultValue={order.problem?.find((row) => row.productId === productId)?.quantity ?? 0}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </fieldset>
      ) : null}
      <Field name="reason" label="Reason" hint={REASON_HINTS[action]} error={fields.reason}>
        {(control) => <textarea {...control} maxLength={300} />}
      </Field>
      <div className={form.actions}>
        <Button variant="outline" onClick={close}>
          Go back
        </Button>
        <Button type="submit" variant={action === "REPORT" ? "default" : "destructive"} disabled={pending}>
          {pending ? "Saving…" : title}
        </Button>
      </div>
    </form>
  );
}

function DispatchForm({ close, ...order }: Props & { close: () => void }) {
  const { pending, message, fields, perform } = useOrderAction(order);
  return (
    <form
      className={form.form}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        const data = new FormData(event.currentTarget);
        perform("DISPATCH", { carrier: String(data.get("carrier")), reference: String(data.get("reference")) }, close);
      }}
    >
      <FormMessage>{message}</FormMessage>
      <Field name="carrier" label="Carrier" hint="Or your own vehicle." error={fields.carrier}>
        {(control) => <Input {...control} maxLength={80} autoComplete="off" />}
      </Field>
      <Field
        name="reference"
        label="Tracking reference (optional)"
        hint="Dispatching takes the units out of stock. This cannot be undone."
        error={fields.reference}
      >
        {(control) => <Input {...control} maxLength={80} autoComplete="off" />}
      </Field>
      <div className={form.actions}>
        <Button variant="outline" onClick={close}>
          Go back
        </Button>
        <Button type="submit" disabled={pending}>
          {pending ? "Saving…" : "Dispatch order"}
        </Button>
      </div>
    </form>
  );
}
