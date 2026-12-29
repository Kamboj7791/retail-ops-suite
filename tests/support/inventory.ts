import type { RequestContext } from "@/server/auth/context";
import { InventoryModel } from "@/server/db/models/inventory";
import { StockMovementModel } from "@/server/db/models/stock-movement";
import { scoped } from "@/server/db/tenant-scope";
import { adjustStock } from "@/server/modules/inventory/adjust-stock";
import type { AdjustStockInput } from "@/server/modules/inventory/schema";
import { createProductSchema } from "@/server/modules/products/schema";
import { createProduct } from "@/server/modules/products/service";
import { createWarehouse } from "@/server/modules/warehouses/service";

let counter = 0;
const unique = (prefix: string) => `${prefix}-${(counter += 1)}`;

export const newKey = () => crypto.randomUUID();

export async function addProduct(admin: RequestContext, fields: Record<string, unknown> = {}): Promise<string> {
  const defaults = { sku: unique("SKU"), name: "Test Jar", category: "Jars", pricePaise: 10_000, reorderLevel: 10 };
  return (await createProduct(admin, createProductSchema.parse({ ...defaults, ...fields }))).id;
}

export async function addWarehouse(admin: RequestContext, code = unique("WH")): Promise<string> {
  return (await createWarehouse(admin, { code, name: "Test Depot", city: "Pune", address: "1 Example Road" })).id;
}

export const adjust = (
  user: RequestContext,
  productId: string,
  warehouseId: string,
  change: Partial<AdjustStockInput> = {},
  key = newKey(),
) => adjustStock(user, key, { productId, warehouseId, type: "RECEIPT", quantity: 10, reason: "Test delivery", ...change });

export const inventoryOf = (user: RequestContext) => InventoryModel.find(scoped(user)).lean();
export const movementsOf = (user: RequestContext) =>
  StockMovementModel.find(scoped(user)).sort({ createdAt: 1, _id: 1 }).lean();
