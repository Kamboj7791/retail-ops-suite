import "server-only";
import { ORDER_STATUSES, type OrderStatus } from "@/lib/orders";
import type { RequestContext } from "@/server/auth/context";
import { authorize, can } from "@/server/auth/permissions";
import { OrderModel } from "@/server/db/models/order";
import { scoped } from "@/server/db/tenant-scope";
import { dayOf, lastDays, startOfDay } from "../days";
import { FULFILMENT, visibleOrders } from "./rules";

/** Orders that count as sales. Their totals include GST. */
const SALES = FULFILMENT;
/** Orders that may still become sales. */
const PENDING: OrderStatus[] = ["DRAFT", "SUBMITTED"];

export type StatusTotal = { status: OrderStatus; count: number; valuePaise: number | null };
export type OrderTotalsReport = {
  byStatus: StatusTotal[];
  /** Null for roles that may not see what orders are worth. */
  value: { salesPaise: number; pendingPaise: number } | null;
};

/** All orders the user may see, as they are now. */
export async function getOrderTotals(context: RequestContext): Promise<OrderTotalsReport> {
  authorize(context, "orders:read-approved");
  const seesMoney = can(context.role, "metrics:revenue");
  const seesAll = can(context.role, "orders:read-all");
  const rows = await OrderModel.aggregate<{ _id: OrderStatus; count: number; value: number }>([
    { $match: scoped(context, visibleOrders(context)) },
    { $group: { _id: "$status", count: { $sum: 1 }, value: { $sum: "$totalPaise" } } },
  ]);

  const row = (status: OrderStatus) => rows.find(({ _id }) => _id === status);
  const worth = (statuses: OrderStatus[]) => statuses.reduce((sum, status) => sum + (row(status)?.value ?? 0), 0);
  const shown = seesAll ? ORDER_STATUSES : [...FULFILMENT, "CANCELLED" as const];
  return {
    byStatus: shown.map((status) => ({
      status,
      count: row(status)?.count ?? 0,
      valuePaise: seesMoney ? (row(status)?.value ?? 0) : null,
    })),
    value: seesMoney ? { salesPaise: worth(SALES), pendingPaise: worth(PENDING) } : null,
  };
}

export type SalesReport = {
  days: number;
  orders: number;
  valuePaise: number;
  /** The same number of days just before. */
  previousPaise: number;
  /** One entry per day, oldest first, also for days without orders. */
  trend: { day: string; orders: number; valuePaise: number }[];
  topProducts: { id: string; sku: string; name: string; units: number; valuePaise: number }[];
};

/** Sales of the last days, today included, by the day the order was created in India. */
export async function getSales(context: RequestContext, days: number, top = 5): Promise<SalesReport> {
  authorize(context, "metrics:revenue");
  const now = new Date();
  const [from, before] = [startOfDay(now, days - 1), startOfDay(now, 2 * days - 1)];
  const sold = (start: Date) => scoped(context, { status: { $in: SALES }, createdAt: { $gte: start } });

  const [byDay, topProducts] = await Promise.all([
    OrderModel.aggregate<{ _id: string; orders: number; value: number }>([
      { $match: sold(before) },
      { $group: { _id: dayOf("$createdAt"), orders: { $sum: 1 }, value: { $sum: "$totalPaise" } } },
    ]),
    OrderModel.aggregate<{ _id: unknown; sku: string; name: string; units: number; value: number }>([
      { $match: sold(from) },
      { $unwind: "$items" },
      {
        $group: {
          _id: "$items.productId",
          sku: { $last: "$items.sku" },
          name: { $last: "$items.name" },
          units: { $sum: "$items.quantity" },
          value: { $sum: "$items.totalPaise" },
        },
      },
      { $sort: { value: -1, _id: 1 } },
      { $limit: top },
    ]),
  ]);

  const trend = lastDays(now, days).map((day) => {
    const row = byDay.find(({ _id }) => _id === day);
    return { day, orders: row?.orders ?? 0, valuePaise: row?.value ?? 0 };
  });
  const valuePaise = trend.reduce((sum, day) => sum + day.valuePaise, 0);
  return {
    days,
    orders: trend.reduce((sum, day) => sum + day.orders, 0),
    valuePaise,
    previousPaise: byDay.reduce((sum, { value }) => sum + value, 0) - valuePaise,
    trend,
    topProducts: topProducts.map(({ _id, sku, name, units, value }) => ({ id: String(_id), sku, name, units, valuePaise: value })),
  };
}
