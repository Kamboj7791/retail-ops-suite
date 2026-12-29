import "server-only";
import type { RequestContext } from "@/server/auth/context";
import { authorize } from "@/server/auth/permissions";
import { ProductModel } from "@/server/db/models/product";
import { scoped } from "@/server/db/tenant-scope";
import { findLowStock } from "../products/service";
import { listWarehouses } from "../warehouses/service";
import { listMovements } from "./movements";

const LIST_LENGTH = 6;

/** Everything on the inventory overview, read from the database on every request. */
export async function getInventoryOverview(context: RequestContext) {
  authorize(context, "stock:read");
  const [products, warehouses, lowStock, recent] = await Promise.all([
    ProductModel.countDocuments(scoped(context, { status: "ACTIVE" as const })),
    listWarehouses(context),
    findLowStock(context, LIST_LENGTH),
    listMovements(context, {}, LIST_LENGTH),
  ]);

  return {
    totals: {
      products,
      warehouses: warehouses.filter(({ active }) => active).length,
      available: warehouses.reduce((sum, { available }) => sum + available, 0),
      reserved: warehouses.reduce((sum, { reserved }) => sum + reserved, 0),
      lowStock: lowStock.total,
    },
    warehouses,
    lowStock: lowStock.products,
    recentMovements: recent.movements,
  };
}
