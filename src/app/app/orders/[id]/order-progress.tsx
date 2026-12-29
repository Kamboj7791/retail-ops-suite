import { formatDateTime } from "@/lib/format";
import { ORDER_PATH, type OrderStatus, STATUS_LABELS } from "@/lib/orders";
import type { OrderDetail } from "@/server/modules/orders/queries";
import styles from "./order-progress.module.scss";

type Step = { status: OrderStatus; state: "done" | "current" | "ahead" | "ended"; at?: string };

/** Where the order is on its way from draft to delivered, or where it ended early. */
export function OrderProgress({ status, timeline }: Pick<OrderDetail, "status" | "timeline">) {
  return (
    <ol className={styles.progress}>
      {stepsOf(status, timeline).map((step) => (
        <li key={step.status} data-state={step.state} aria-current={step.state === "current" ? "step" : undefined}>
          <span className={styles.name}>{STATUS_LABELS[step.status]}</span>
          {step.at ? <time dateTime={step.at}>{formatDateTime(step.at)}</time> : null}
        </li>
      ))}
    </ol>
  );
}

function stepsOf(status: OrderStatus, timeline: OrderDetail["timeline"]): Step[] {
  // The latest time counts: an order can be withdrawn and submitted again.
  const at = (reached: OrderStatus) => timeline.findLast(({ to }) => to === reached)?.at;
  const position = (ORDER_PATH as readonly OrderStatus[]).indexOf(status);
  if (position >= 0) {
    return ORDER_PATH.map((step, index) => ({
      status: step,
      state: index < position ? "done" : index === position ? "current" : "ahead",
      at: index <= position ? at(step) : undefined,
    }));
  }
  const before = timeline.at(-1)?.from ?? "DRAFT";
  const passed = ORDER_PATH.slice(0, (ORDER_PATH as readonly OrderStatus[]).indexOf(before) + 1);
  return [
    ...passed.map((step): Step => ({ status: step, state: "done", at: at(step) })),
    { status, state: "ended", at: at(status) },
  ];
}
