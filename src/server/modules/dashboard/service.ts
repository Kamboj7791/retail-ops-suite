import "server-only";
import type { RequestContext } from "@/server/auth/context";
import { can } from "@/server/auth/permissions";
import { getRunOut } from "../inventory/run-out";
import { getOrderTotals, getSales } from "../orders/reports";
import { findLowStock } from "../products/service";
import { listWarehouses } from "../warehouses/service";

const LIST_LENGTH = 6;

/**
 * Everything on the home page, read from the database on every request. Each report checks
 * the user's permission itself; sales are not even requested for a role that may not see them.
 */
export async function getDashboard(context: RequestContext, days: number) {
  const [orders, sales, lowStock, runOut, warehouses] = await Promise.all([
    getOrderTotals(context),
    can(context.role, "metrics:revenue") ? getSales(context, days) : null,
    findLowStock(context, LIST_LENGTH),
    getRunOut(context, LIST_LENGTH),
    listWarehouses(context),
  ]);
  return { orders, sales, lowStock, runOut, warehouses };
}

export type Dashboard = Awaited<ReturnType<typeof getDashboard>>;
