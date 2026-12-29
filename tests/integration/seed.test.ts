import { execFile } from "node:child_process";
import { promisify } from "node:util";
import type { Types } from "mongoose";
import { describe, expect, it } from "vitest";
import { ADJUSTMENTS } from "@/lib/inventory";
import { CompanyModel } from "@/server/db/models/company";
import { InventoryModel } from "@/server/db/models/inventory";
import { ProductModel } from "@/server/db/models/product";
import { StockMovementModel } from "@/server/db/models/stock-movement";
import { UserModel } from "@/server/db/models/user";
import { WarehouseModel } from "@/server/db/models/warehouse";
import { scoped } from "@/server/db/tenant-scope";
import { findLowStock } from "@/server/modules/products/service";
import { adjust } from "../support/inventory";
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
      for (const row of movements) {
        // The history replays without a gap, and never goes below zero.
        expect(row.previousQuantity).toBe(balances.get(place(row)) ?? 0);
        expect(row.newQuantity).toBe(row.previousQuantity + row.quantityChange);
        expect(row.newQuantity).toBeGreaterThanOrEqual(0);
        expect(Math.sign(row.quantityChange)).toBe(ADJUSTMENTS[row.type].direction);
        expect(row.createdAt.getTime()).toBeLessThanOrEqual(Date.now());
        expect(staff.map(String)).toContain(String(row.userId));
        balances.set(place(row), row.newQuantity);
      }
      expect(inventory.map((row) => [place(row), row.available]).sort()).toEqual([...balances].sort());

      const admin = { companyId, userId: staff[0]!, role: "ADMIN" as const, name: "Admin" };
      const { total } = await findLowStock(admin, 1);
      expect(total).toBeGreaterThan(5);
      expect(total).toBeLessThan(products.length / 3);
    }
  }, 90_000);

  it("leaves later changes alone when repeated, and applies a new password", async () => {
    const [{ companyId, products, warehouses }] = (await snapshot()) as [Awaited<ReturnType<typeof snapshot>>[0]];
    const admin = await UserModel.findOne(scoped({ companyId }, { role: "ADMIN" as const })).orFail();
    const user = { companyId, userId: admin._id, role: "ADMIN" as const, name: admin.name };
    await adjust(user, String(products[0]!._id), String(warehouses[0]!._id), { quantity: 17 });
    const before = await snapshot();

    const { stdout } = await seed("a-new-demo-password");
    expect(stdout).toContain("left unchanged");
    expect(stdout).not.toContain("a-new-demo-password");
    expect(await snapshot()).toEqual(before);
    expect((await signIn("sales@kaveri.example", "a-demo-password", "ip-a")).cookie).toBeUndefined();
    expect((await signIn("sales@kaveri.example", "a-new-demo-password", "ip-b")).cookie).toBeDefined();
  }, 60_000);
});
