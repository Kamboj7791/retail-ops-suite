import { CompanyModel } from "@/server/db/models/company";
import { CustomerModel } from "@/server/db/models/customer";
import { OrderModel } from "@/server/db/models/order";
import { ProductModel } from "@/server/db/models/product";
import { UserModel } from "@/server/db/models/user";
import { WarehouseModel } from "@/server/db/models/warehouse";
import { scoped } from "@/server/db/tenant-scope";
import { withTransaction } from "@/server/db/transaction";
import { buildCustomers, buildOrders } from "./build-orders";
import { COMPANIES } from "./companies";

/**
 * Gives each demo company its customers and orders, once. A company that already has either
 * is left exactly as it is, and each company is written whole or not at all.
 */
export async function seedOrders(now = new Date()): Promise<string[]> {
  const report: string[] = [];

  for (const [index, { slug, name }] of COMPANIES.entries()) {
    const added = await withTransaction(async (session) => {
      // Also makes two seeds running at once take turns.
      const company = await CompanyModel.findOneAndUpdate({ slug }, { $inc: { staffRevision: 1 } }, { session }).lean();
      if (!company) throw new Error(`Company ${slug} is missing. Seed the companies first.`);
      const context = { companyId: company._id };
      if (await CustomerModel.exists(scoped(context)).session(session)) return null;
      if (await OrderModel.exists(scoped(context)).session(session)) return null;

      const active = scoped(context, { status: "ACTIVE" as const });
      const products = await ProductModel.find(active, "sku name pricePaise taxRateBps", { session }).sort({ sku: 1 }).lean();
      const warehouses = await WarehouseModel.find(scoped(context, { active: true }), "_id", { session }).sort({ code: 1 }).lean();
      const users = await UserModel.find(scoped(context), "role", { session }).sort({ email: 1 }).lean();
      const admin = users.find(({ role }) => role === "ADMIN")?._id;
      if (!admin || products.length === 0 || warehouses.length === 0) return null;
      // A role may have been changed since the first seed.
      const sales = users.find(({ role }) => role === "SALES")?._id ?? admin;

      const customers = buildCustomers(slug, company._id, now, 2000 + index);
      const orders = buildOrders(
        { ...context, people: { admin, sales }, customers, products, warehouseIds: warehouses.map(({ _id }) => _id) },
        now,
        3000 + index,
      );
      await CustomerModel.insertMany(customers, { session });
      await OrderModel.insertMany(orders, { session });
      await CompanyModel.updateOne({ _id: company._id }, { $set: { lastOrderNumber: orders.length } }, { session });
      return `${customers.length} customers, ${orders.length} orders waiting for a decision or closed before one`;
    });
    report.push(`${name}: ${added ?? "customers and orders left unchanged"}`);
  }

  return report;
}
