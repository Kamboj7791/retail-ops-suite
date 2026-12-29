import "server-only";
import type { Types } from "mongoose";
import { OrderModel } from "@/server/db/models/order";
import { StockMovementModel } from "@/server/db/models/stock-movement";
import { scoped, type TenantContext } from "@/server/db/tenant-scope";
import { withTransaction } from "@/server/db/transaction";
import { AppError } from "@/server/errors/app-error";
import { hasReservation, reserveStock } from "./stock";

export type ReconcileReport = {
  reserved: string[];
  /** Still approved, still without stock. An admin has to decide about these. */
  short: { number: string; message: string }[];
};

const REASON = "Reserved later: this order was approved before approvals reserved stock";

/**
 * Reserves stock for orders that were approved before approvals did so, oldest first. Each
 * order gets everything it needs or nothing. Running it again only looks at what is left.
 */
export async function reconcileReservations(context: TenantContext): Promise<ReconcileReport> {
  const report: ReconcileReport = { reserved: [], short: [] };

  for (const { _id, number } of await findUnreserved(context)) {
    try {
      if (await reserveLater(context, _id)) report.reserved.push(number);
    } catch (error) {
      if (!(error instanceof AppError) || error.code !== "INSUFFICIENT_STOCK") throw error;
      report.short.push({ number, message: error.message });
    }
  }
  return report;
}

async function findUnreserved(context: TenantContext) {
  const approved = await OrderModel.find(scoped(context, { status: "APPROVED" as const }), "number")
    .sort({ createdAt: 1, _id: 1 })
    .lean();
  const reserved = await StockMovementModel.distinct(
    "orderId",
    scoped(context, { type: "RESERVE" as const, orderId: { $in: approved.map(({ _id }) => _id) } }),
  );
  const done = new Set(reserved.map(String));
  return approved.filter(({ _id }) => !done.has(_id.toString()));
}

/** False when the order changed or got its stock in the meantime. */
function reserveLater(context: TenantContext, orderId: Types.ObjectId): Promise<boolean> {
  return withTransaction(async (session) => {
    const order = await OrderModel.findOne(scoped(context, { _id: orderId, status: "APPROVED" as const }), null, {
      session,
    }).lean();
    if (!order || (await hasReservation(context, orderId, session))) return false;

    // Nobody is signed in here, so the entries name the person whose approval they complete.
    const { userId } = order.timeline.findLast(({ action }) => action === "APPROVE")!;
    const step = { action: "RESERVE", from: "APPROVED", to: "APPROVED", userId, at: new Date(), reason: REASON };
    // Changing the order makes a simultaneous cancellation conflict instead of missing this.
    await OrderModel.updateOne(
      scoped(context, { _id: orderId, status: order.status, version: order.version }),
      { $inc: { version: 1 }, $push: { timeline: step } },
      { session, runValidators: true },
    );
    await reserveStock({ ...context, userId }, order, REASON, session);
    return true;
  });
}
