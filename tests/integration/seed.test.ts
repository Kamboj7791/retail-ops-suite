import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { ADJUSTMENTS, type AdjustmentType, ORDER_MOVEMENTS } from "@/lib/inventory";
import { ORDER_STATUSES } from "@/lib/orders";
import { priceLine, sumLines } from "@/lib/pricing";
import { CompanyModel } from "@/server/db/models/company";
import { CustomerModel } from "@/server/db/models/customer";
import { InventoryModel } from "@/server/db/models/inventory";
import { OrderModel } from "@/server/db/models/order";
import { ProductModel } from "@/server/db/models/product";
import { StockMovementModel } from "@/server/db/models/stock-movement";
import { UserModel } from "@/server/db/models/user";
import { WarehouseModel } from "@/server/db/models/warehouse";
import { scoped } from "@/server/db/tenant-scope";
import { findLowStock } from "@/server/modules/products/service";
import { reconcileReservations } from "@/server/modules/orders/reconcile";
import { adjust } from "../support/inventory";
import { advance, expectStockToAddUp } from "../support/orders";
import { signIn } from "../support/sign-in";
import { setupTestDatabase } from "../support/test-database";

setupTestDatabase();

// Runs the real script: plain Node resolves modules differently from Vitest.
const seed = (password: string) =>
  promisify(execFile)(
    process.execPath,
    ["node_modules/tsx/dist/cli.mjs", "--conditions=react-server", "scripts/seed/index.ts"],
    { env: { ...process.env, SEED_PASSWORD: password } },
  );

async function snapshot() {
  const companies = await CompanyModel.find().sort({ slug: 1 }).lean();
  return Promise.all(
    companies.map(async ({ _id: companyId, slug }) => {
      const mine = scoped({ companyId });
      return {
        companyId,
        slug,
        warehouses: await WarehouseModel.find(mine).sort({ _id: 1 }).lean(),
        products: await ProductModel.find(mine).sort({ _id: 1 }).lean(),
        inventory: await InventoryModel.find(mine).sort({ _id: 1 }).lean(),
        lastOrderNumber: (await CompanyModel.findById(companyId).lean())?.lastOrderNumber,
        customers: await CustomerModel.find(mine).sort({ _id: 1 }).lean(),
        orders: await OrderModel.find(mine).sort({ number: 1 }).lean(),
        movements: await StockMovementModel.find(mine).sort({ createdAt: 1, _id: 1 }).lean(),
      };
    }),
  );
}

describe("seed command", () => {
  it("refuses to run without a password", async () => {
    await expect(seed("")).rejects.toMatchObject({ code: 1, stderr: expect.stringContaining("Set SEED_PASSWORD") });
  });

  it("creates consistent demo data once, even when started twice at the same time", async () => {
    await Promise.all([seed("a-demo-password"), seed("a-demo-password")]);
    const companies = await snapshot();

    expect(companies.map(({ slug }) => slug)).toEqual(["kaveri", "meridian"]);
    expect(companies.reduce((sum, { products }) => sum + products.length, 0)).toBeGreaterThanOrEqual(200);

    for (const { companyId, warehouses, products, inventory, movements } of companies) {
      expect(await UserModel.countDocuments(scoped({ companyId }))).toBe(3);
      expect((await UserModel.distinct("role", scoped({ companyId }))).sort()).toEqual(["ADMIN", "SALES", "WAREHOUSE"]);
      expect(warehouses.length).toBeGreaterThanOrEqual(2);
      expect(new Set(products.map(({ sku }) => sku)).size).toBe(products.length);

      const roles = { role: { $in: ["ADMIN" as const, "WAREHOUSE" as const] } };
      const staff = (await UserModel.find(scoped({ companyId }, roles), "_id").lean()).map(({ _id }) => _id);
      const place = (row: { productId: Types.ObjectId; warehouseId: Types.ObjectId }) => `${row.productId}/${row.warehouseId}`;
      const balances = new Map<string, number>();
      const reserved = new Map<string, number>();
      for (const row of movements) {
        // The history replays without a gap, and never goes below zero.
        expect(row.previousQuantity).toBe(balances.get(place(row)) ?? 0);
        expect(row.newQuantity).toBe(row.previousQuantity + row.quantityChange);
        expect(row.newQuantity).toBeGreaterThanOrEqual(0);
        expect(row.previousReserved).toBe(reserved.get(place(row)) ?? 0);
        expect(row.newReserved).toBe(row.previousReserved! + row.reservedChange!);
        expect(row.newReserved).toBeGreaterThanOrEqual(0);
        reserved.set(place(row), row.newReserved!);
        if (!(row.type in ORDER_MOVEMENTS)) {
          expect(Math.sign(row.quantityChange)).toBe(ADJUSTMENTS[row.type as AdjustmentType].direction);
        }
        expect(row.createdAt.getTime()).toBeLessThanOrEqual(Date.now());
        expect(staff.map(String)).toContain(String(row.userId));
        balances.set(place(row), row.newQuantity);
      }
      expect(inventory.map((row) => [place(row), row.available]).sort()).toEqual([...balances].sort());
      expect(inventory.map((row) => [place(row), row.reserved]).sort()).toEqual([...reserved].sort());

      const admin = { companyId, userId: staff[0]!, role: "ADMIN" as const, name: "Admin" };
      const { total } = await findLowStock(admin, 1);
      expect(total).toBeGreaterThan(5);
      expect(total).toBeLessThan(products.length / 3);
      await expectStockToAddUp(admin);
      // Nothing in the demo data needs repair, and the application can work with it.
      expect(await reconcileReservations(admin)).toEqual({ reserved: [], short: [] });
    }
  }, 90_000);

  it("creates 2,000 orders whose totals and history add up", async () => {
    expect((await snapshot()).reduce((sum, { orders }) => sum + orders.length, 0)).toBeGreaterThanOrEqual(2000);
    for (const { customers, orders, products, warehouses, lastOrderNumber } of await snapshot()) {
      expect(customers.length).toBeGreaterThanOrEqual(30);
      expect(lastOrderNumber).toBe(orders.length);
      expect(new Set(orders.map(({ status }) => status))).toEqual(new Set(ORDER_STATUSES));
      expect(customers.every(({ email, phone }) => email.endsWith(".example") && phone.startsWith("+910000"))).toBe(true);

      for (const order of orders) {
        expect(customers.map(({ _id }) => String(_id))).toContain(String(order.customerId));
        expect(warehouses.map(({ _id }) => String(_id))).toContain(String(order.warehouseId));
        for (const item of order.items) {
          const product = products.find(({ _id }) => _id.equals(item.productId));
          expect(item).toMatchObject({ sku: product?.sku, unitPricePaise: product?.pricePaise });
          expect(item).toMatchObject(priceLine(item, order.discountBps));
        }
        expect(order).toMatchObject(sumLines(order.items));

        expect(order.timeline[0]).toMatchObject({ action: "CREATE", from: null, to: "DRAFT" });
        expect(order.timeline.at(-1)?.to).toBe(order.status);
        expect(order.timeline.length).toBe(order.version);
        order.timeline.slice(1).forEach((event, index) => {
          const previous = order.timeline[index]!;
          expect(event.from).toBe(previous.to);
          expect(event.at.getTime()).toBeGreaterThan(previous.at.getTime());
          expect(event.at.getTime()).toBeLessThanOrEqual(Date.now());
          expect(Boolean(event.reason)).toBe(["REJECT", "CANCEL", "REPORT"].includes(event.action));
        });
        const reached = order.timeline.map(({ to }) => to);
        expect(Boolean(order.packedItems)).toBe(reached.includes("PACKED"));
        expect(Boolean(order.shipment)).toBe(reached.includes("DISPATCHED"));
      }
    }
  });

  it("creates orders the application can carry on with", async () => {
    const [{ companyId, orders }] = (await snapshot()) as [Awaited<ReturnType<typeof snapshot>>[0]];
    const { _id: userId, name } = await UserModel.findOne(scoped({ companyId }, { role: "ADMIN" as const })).orFail().lean();
    const admin = { companyId, userId, role: "ADMIN" as const, name };
    const idOf = (status: string) => orders.find((order) => order.status === status)!._id.toString();
    await advance(admin, idOf("APPROVED"), "PACK", "DISPATCH", "DELIVER");
    await advance(admin, idOf("PACKED"), "CANCEL");
    await expectStockToAddUp(admin);
  });

  it("adds missing tax rates to an older database, but no orders on top of its own stock history", async () => {
    const [{ companyId, products, movements, inventory }] = (await snapshot()) as [Awaited<ReturnType<typeof snapshot>>[0]];
    await CustomerModel.collection.deleteMany({ companyId });
    await OrderModel.collection.deleteMany({ companyId });
    await ProductModel.collection.updateMany({ companyId }, { $unset: { taxRateBps: 1 } });
    await ProductModel.collection.updateOne({ _id: products[0]!._id }, { $set: { taxRateBps: 500 } });
    const { stdout } = await seed("a-demo-password");
    expect(stdout).toContain("no orders added, because its stock changed recently");

    const [after] = await snapshot();
    expect(after!.orders).toEqual([]);
    expect([after!.movements, after!.inventory]).toEqual([movements, inventory]);
    expect(after!.products.filter(({ taxRateBps }) => taxRateBps === 1800)).toHaveLength(products.length - 1);
    expect(after!.products[0]!.taxRateBps).toBe(500);
  }, 60_000);

  it("leaves later changes alone when repeated, and applies a new password", async () => {
    // The second company still has its orders; the first lost them in the test above.
    const [, { companyId, products, warehouses, orders }] = (await snapshot()) as [unknown, Awaited<ReturnType<typeof snapshot>>[0]];
    const admin = await UserModel.findOne(scoped({ companyId }, { role: "ADMIN" as const })).orFail();
    const user = { companyId, userId: admin._id, role: "ADMIN" as const, name: admin.name };
    await adjust(user, String(products[0]!._id), String(warehouses[0]!._id), { quantity: 17 });
    await advance(user, orders.find(({ status }) => status === "PACKED")!._id.toString(), "DISPATCH");
    await CustomerModel.updateOne(scoped(user, { code: "CUS-001" }), { $set: { name: "Renamed Store" } });
    const before = await snapshot();

    const { stdout } = await seed("a-new-demo-password");
    expect(stdout.match(/left unchanged/g)).toHaveLength(3);
    expect(stdout).not.toContain("a-new-demo-password");
    expect(await snapshot()).toEqual(before);
    expect((await signIn("sales@kaveri.example", "a-demo-password", "ip-a")).cookie).toBeUndefined();
    expect((await signIn("sales@kaveri.example", "a-new-demo-password", "ip-b")).cookie).toBeDefined();
  }, 60_000);
});
