"use client";

import { useRouter } from "next/navigation";
import type { ReactNode } from "react";
import { Dialog } from "@/components/suite/dialog";
import { Field, FormMessage } from "@/components/suite/field";
import form from "@/components/suite/form.module.scss";
import page from "@/components/suite/page.module.scss";
import { Button } from "@/components/ui/button";
import { sendJson } from "@/lib/api-client";
import type { OrderAction } from "@/lib/orders";
import { useRequestKey } from "@/lib/use-request-key";
import { useSave } from "@/lib/use-save";

type Props = {
  id: string;
  version: number;
  /** What this user may do now. The server decides this, and checks it again. */
  actions: OrderAction[];
  /** The edit link, when there is one. */
  children?: ReactNode;
};

/** Sends one change of status and shows what the server says about it. */
function useOrderAction({ id, version }: Pick<Props, "id" | "version">) {
  const router = useRouter();
  const requestKey = useRequestKey();
  const { pending, message, fields, save } = useSave();

  const perform = (action: OrderAction, reason?: string, done?: () => void) =>
    save(async () => {
      const body = { version, reason };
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
      </div>
      <FormMessage>{message}</FormMessage>
    </div>
  );
}

type ReasonDialogProps = Props & { action: "CANCEL" | "REJECT"; title: string; button: string };

function ReasonDialog({ title, button, ...props }: ReasonDialogProps) {
  return (
    <Dialog title={title} trigger={{ variant: "outline", children: button }}>
      {(close) => <ReasonForm {...props} title={title} close={close} />}
    </Dialog>
  );
}

function ReasonForm({ action, title, close, ...order }: Props & { action: OrderAction; title: string; close: () => void }) {
  const { pending, message, fields, perform } = useOrderAction(order);
  return (
    <form
      className={form.form}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        perform(action, String(new FormData(event.currentTarget).get("reason") ?? ""), close);
      }}
    >
      <FormMessage>{message}</FormMessage>
      <Field name="reason" label="Reason" hint="Kept in the order history. This cannot be undone." error={fields.reason}>
        {(control) => <textarea {...control} maxLength={300} />}
      </Field>
      <div className={form.actions}>
        <Button variant="outline" onClick={close}>
          Go back
        </Button>
        <Button type="submit" variant="destructive" disabled={pending}>
          {pending ? "Saving…" : title}
        </Button>
      </div>
    </form>
  );
}
