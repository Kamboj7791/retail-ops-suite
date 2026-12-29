import { DEFAULT_TAX_BPS } from "@/lib/pricing";
import { CompanyModel } from "@/server/db/models/company";
import { InventoryModel } from "@/server/db/models/inventory";
import { ProductModel } from "@/server/db/models/product";
import { StockMovementModel } from "@/server/db/models/stock-movement";
import { UserModel } from "@/server/db/models/user";
import { WarehouseModel } from "@/server/db/models/warehouse";
import { scoped } from "@/server/db/tenant-scope";
import { withTransaction } from "@/server/db/transaction";
import { buildInventory } from "./build-inventory";
import { ORDER_DAYS } from "./build-orders";
import { INVENTORY } from "./catalogue";

/**
 * Gives each demo company its inventory, once. A company that already has products is left
 * exactly as it is, and each company is written whole or not at all.
 */
export async function seedInventory(now = new Date()): Promise<string[]> {
  const report: string[] = [];
  // The orders continue the stock history from here.
  const end = new Date(now.getTime() - ORDER_DAYS * 24 * 60 * 60 * 1000);

  for (const [index, [slug, content]] of Object.entries(INVENTORY).entries()) {
    const company = await CompanyModel.findOne({ slug }, "name").lean();
    if (!company) throw new Error(`Company ${slug} is missing. Seed the companies first.`);
    const context = { companyId: company._id };

    // Products saved before tax rates existed. Any rate already set is kept.
    await ProductModel.updateMany(scoped(context, { taxRateBps: { $exists: false } }), {
      $set: { taxRateBps: DEFAULT_TAX_BPS },
    });

    const staff = await UserModel.find(scoped(context, { role: { $in: ["ADMIN" as const, "WAREHOUSE" as const] } }), "_id")
      .sort({ email: 1 })
      .lean();
    const data = buildInventory(content, { ...context, staff: staff.map(({ _id }) => _id) }, end, 1000 + index);

    const added = await withTransaction(async (session) => {
      // Makes two seeds running at once take turns, so the second one sees the first's data.
      await CompanyModel.updateOne({ _id: company._id }, { $inc: { staffRevision: 1 } }, { session });
      if (await ProductModel.exists(scoped(context)).session(session)) return false;
      await WarehouseModel.insertMany(data.warehouses, { session });
      await ProductModel.insertMany(data.products, { session });
      await InventoryModel.insertMany(data.inventory, { session });
      await StockMovementModel.insertMany(data.movements, { session });
      return true;
    });

    report.push(
      added
        ? `${company.name}: ${data.products.length} products, ${data.warehouses.length} warehouses, ${data.movements.length} stock movements`
        : `${company.name}: inventory already present, left unchanged`,
    );
  }

  return report;
}
