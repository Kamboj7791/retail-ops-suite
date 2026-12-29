import { CompanyModel } from "@/server/db/models/company";
import { CustomerModel } from "@/server/db/models/customer";
import { InventoryModel } from "@/server/db/models/inventory";
import { OrderModel } from "@/server/db/models/order";
import { ProductModel } from "@/server/db/models/product";
import { StockMovementModel } from "@/server/db/models/stock-movement";
import { UserModel } from "@/server/db/models/user";
import { scoped } from "@/server/db/tenant-scope";
import { withTransaction } from "@/server/db/transaction";
import type { Role } from "@/server/auth/permissions";
import { buildCustomers, buildOrders, ORDER_DAYS } from "./build-orders";
import { COMPANIES } from "./companies";

/**
 * Gives each demo company its customers and orders, once, together with what those orders did
 * to its stock. Each company is written whole or not at all. A company is left exactly as it
 * is when it has customers or orders, or when its stock changed after the seeded history.
 */
export async function seedOrders(now = new Date()): Promise<string[]> {
  const report: string[] = [];
  for (const [index, { slug, name }] of COMPANIES.entries()) {
    report.push(`${name}: ${await seedCompany(slug, now, index)}`);
  }
  return report;
}

const seedCompany = (slug: string, now: Date, index: number): Promise<string> =>
  withTransaction(
    async (session) => {
      // Also makes two seeds running at once take turns.
      const company = await CompanyModel.findOneAndUpdate({ slug }, { $inc: { staffRevision: 1 } }, { session }).lean();
      if (!company) throw new Error(`Company ${slug} is missing. Seed the companies first.`);
      const context = { companyId: company._id };
      if (await CustomerModel.exists(scoped(context)).session(session)) return "customers and orders left unchanged";
      if (await OrderModel.exists(scoped(context)).session(session)) return "customers and orders left unchanged";

      const start = new Date(now.getTime() - ORDER_DAYS * 24 * 60 * 60 * 1000);
      if (await StockMovementModel.exists(scoped(context, { createdAt: { $gt: start } })).session(session)) {
        return "no orders added, because its stock changed recently. Recreate the database to get them";
      }

      const products = await ProductModel.find(
        scoped(context, { status: "ACTIVE" as const }),
        "sku name pricePaise taxRateBps reorderLevel",
        { session },
      ).sort({ sku: 1 }).lean();
      const ids = products.map(({ _id }) => _id.toString());
      const inventory = (await InventoryModel.find(scoped(context), null, { session }).sort({ _id: 1 }).lean()).filter(
        ({ productId }) => ids.includes(productId.toString()),
      );
      const users = await UserModel.find(scoped(context), "role", { session }).sort({ email: 1 }).lean();
      const find = (role: Role) => users.find((user) => user.role === role)?._id;
      const admin = find("ADMIN");
      if (!admin || inventory.length === 0) return "no orders added, because it has no admin or no stock";
      // A role may have been changed since the first seed.
      const people = { admin, sales: find("SALES") ?? admin, warehouse: find("WAREHOUSE") ?? admin };

      const customers = buildCustomers(slug, company._id, now, 2000 + index);
      const { orders, movements } = buildOrders({ ...context, people, customers, products, inventory }, now, 3000 + index);
      await CustomerModel.insertMany(customers, { session });
      await OrderModel.insertMany(orders, { session });
      await StockMovementModel.insertMany(movements, { session });
      await InventoryModel.bulkWrite(
        inventory.map(({ _id, available, reserved }) => ({
          updateOne: { filter: scoped(context, { _id }), update: { $set: { available, reserved } } },
        })),
        { session },
      );
      await CompanyModel.updateOne({ _id: company._id }, { $set: { lastOrderNumber: orders.length } }, { session });
      return `${customers.length} customers, ${orders.length} orders, ${movements.length} stock movements`;
    },
    // Much more data than one request writes, and a second seed may be waiting for its turn.
    { deadlineMs: 60_000 },
  );
