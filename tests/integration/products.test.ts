import mongoose, { Types } from "mongoose";
import { beforeAll, beforeEach, describe, expect, it } from "vitest";
import { ensureIndexes } from "@/server/db/ensure-indexes";
import { ProductModel } from "@/server/db/models/product";
import { StockMovementModel } from "@/server/db/models/stock-movement";
import { scoped } from "@/server/db/tenant-scope";
import { getInventoryOverview } from "@/server/modules/inventory/overview";
import { listProductsSchema } from "@/server/modules/products/schema";
import { buildSearchKeys, searchFilter } from "@/server/modules/search";
import { findLowStock, getProduct, listCategories, listProducts, updateProduct } from "@/server/modules/products/service";
import { listWarehouses, updateWarehouse } from "@/server/modules/warehouses/service";
import { createCompany } from "../support/companies";
import { addProduct, addWarehouse, adjust } from "../support/inventory";
import { setupTestDatabase } from "../support/test-database";

setupTestDatabase();
beforeAll(() => ensureIndexes());

let company: Awaited<ReturnType<typeof createCompany>>;
beforeEach(async () => {
  company = await createCompany(`c-${crypto.randomUUID().slice(0, 8)}`);
});

const list = (query: Record<string, unknown> = {}) => listProducts(company.sales, listProductsSchema.parse(query));
const names = async (query: Record<string, unknown> = {}) => (await list(query)).products.map(({ name }) => name);

describe("products", () => {
  it("keeps SKUs unique inside a company, ignoring case, but not across companies", async () => {
    await addProduct(company.admin, { sku: "jar-1" });
    await expect(addProduct(company.admin, { sku: "JAR-1" })).rejects.toMatchObject({ code: "CONFLICT" });
    const other = await addProduct(company.admin, { sku: "jar-2" });
    await expect(updateProduct(company.admin, other, { sku: "JAR-1" })).rejects.toMatchObject({
      code: "CONFLICT",
      message: "Another product already uses the SKU JAR-1.",
    });

    const neighbour = await createCompany(`n-${crypto.randomUUID().slice(0, 8)}`);
    await addProduct(neighbour.admin, { sku: "jar-1" });
  });

  it("archives and restores without losing stock or history", async () => {
    const id = await addProduct(company.admin, { name: "Old Jar" });
    await adjust(company.admin, id, await addWarehouse(company.admin), { quantity: 30 });
    await updateProduct(company.admin, id, { status: "ARCHIVED" });
    expect(await names()).toEqual([]);
    expect(await names({ status: "ARCHIVED" })).toEqual(["Old Jar"]);
    expect(await names({ status: "ALL" })).toEqual(["Old Jar"]);
    expect(await getProduct(company.sales, id)).toMatchObject({ status: "ARCHIVED", available: 30 });
    await updateProduct(company.admin, id, { status: "ACTIVE" });
    expect(await names()).toEqual(["Old Jar"]);
  });

  it("finds a renamed product by its new name only, and still by SKU", async () => {
    const id = await addProduct(company.admin, { name: "Blue Vase", sku: "VS-9" });
    await updateProduct(company.admin, id, { name: "Green Urn" });
    expect(await names({ q: "blue" })).toEqual([]);
    expect(await names({ q: "gre" })).toEqual(["Green Urn"]);
    expect(await names({ q: "vs-9" })).toEqual(["Green Urn"]);
  });

  it("shows stock for every active warehouse, also where there is none", async () => {
    const id = await addProduct(company.admin);
    const [a, , c] = [await addWarehouse(company.admin, "A1"), await addWarehouse(company.admin, "B1"), await addWarehouse(company.admin, "C1")];
    await adjust(company.admin, id, a, { quantity: 7 });
    await updateWarehouse(company.admin, c, { active: false });
    const { stock, available } = await getProduct(company.sales, id);
    expect(available).toBe(7);
    expect(stock.map(({ code, available }) => [code, available])).toEqual([["A1", 7], ["B1", 0]]);
  });
});

describe("the product list", () => {
  it("searches words of the name and the SKU by prefix, treating symbols literally", async () => {
    await addProduct(company.admin, { name: "Copper Water Jug", sku: "KT-JUG-15" });
    await addProduct(company.admin, { name: "Copper Lamp", sku: "LG-LMP" });
    expect(await names({ q: "copper" })).toHaveLength(2);
    expect(await names({ q: "JUG cop" })).toEqual(["Copper Water Jug"]);
    expect(await names({ q: "kt-jug" })).toEqual(["Copper Water Jug"]);
    expect(await names({ q: "lmp" })).toEqual(["Copper Lamp"]);
    for (const q of [".*", "c.pper", "(", "[a-z]", "$ne", "opper"]) expect(await names({ q })).toEqual([]);
  });

  it("filters by category, warehouse and low stock together", async () => {
    const [north, south] = [await addWarehouse(company.admin), await addWarehouse(company.admin)];
    const lamp = await addProduct(company.admin, { name: "Lamp", category: "Lighting", reorderLevel: 10 });
    const bulb = await addProduct(company.admin, { name: "Bulb", category: "Lighting", reorderLevel: 10 });
    const jar = await addProduct(company.admin, { name: "Jar", category: "Jars", reorderLevel: 10 });
    await addProduct(company.admin, { name: "Never stocked", category: "Jars", reorderLevel: 0 });
    // Lamp: 8 + 8 is not low, although each warehouse alone is under the level.
    await adjust(company.admin, lamp, north, { quantity: 8 });
    await adjust(company.admin, lamp, south, { quantity: 8 });
    await adjust(company.admin, bulb, north, { quantity: 10 });
    await adjust(company.admin, jar, south, { quantity: 11 });

    expect(await names({ category: "Lighting" })).toEqual(["Bulb", "Lamp"]);
    expect(await names({ warehouse: north })).toEqual(["Bulb", "Lamp"]);
    expect(await names({ stock: "low" })).toEqual(["Bulb", "Never stocked"]);
    expect(await names({ stock: "low", warehouse: north })).toEqual(["Bulb"]);
    expect(await names({ stock: "low", warehouse: south })).toEqual([]);
    expect((await list({ warehouse: north, q: "lamp" })).products[0]).toMatchObject({ available: 8, stockStatus: "OK" });
    expect((await list({ q: "lamp" })).products[0]).toMatchObject({ available: 16 });
    expect((await list({ q: "never" })).products[0]).toMatchObject({ available: 0, stockStatus: "OUT" });
    expect(await listCategories(company.sales)).toEqual(["Jars", "Lighting"]);
  });

  it("sorts by every column and pages without gaps or repeats", async () => {
    const warehouse = await addWarehouse(company.admin);
    for (let index = 0; index < 30; index += 1) {
      // Equal prices on purpose: ties must not move between pages.
      const id = await addProduct(company.admin, { name: `Item ${String(index).padStart(2, "0")}`, pricePaise: (index % 3) * 100 });
      if (index < 4) await adjust(company.admin, id, warehouse, { quantity: index + 1 });
    }
    for (const sort of ["name", "sku", "category", "price", "available"]) {
      for (const dir of ["asc", "desc"]) {
        const [first, second] = [await list({ sort, dir }), await list({ sort, dir, page: 2 })];
        expect(first).toMatchObject({ total: 30, pageCount: 2 });
        const rows = [...first.products, ...second.products];
        expect(new Set(rows.map(({ id }) => id)).size).toBe(30);
        const field = sort === "price" ? "pricePaise" : (sort as "name");
        const values = rows.map((row) => row[field]);
        const ordered = [...values].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
        expect(values).toEqual(dir === "asc" ? ordered : ordered.reverse());
      }
    }
    expect((await list({ sort: "available", dir: "desc" })).products[0]).toMatchObject({ available: 4 });
    expect(await list({ page: 9 })).toMatchObject({ products: [], total: 30, pageCount: 2 });
  });

  it("orders low stock by urgency", async () => {
    const warehouse = await addWarehouse(company.admin);
    const half = await addProduct(company.admin, { name: "Half", reorderLevel: 10 });
    const nearly = await addProduct(company.admin, { name: "Nearly", reorderLevel: 100 });
    await addProduct(company.admin, { name: "Empty", reorderLevel: 5 });
    await adjust(company.admin, half, warehouse, { quantity: 5 });
    await adjust(company.admin, nearly, warehouse, { quantity: 90 });
    const { products, total } = await findLowStock(company.sales, 2);
    expect(products.map(({ name }) => name)).toEqual(["Empty", "Half"]);
    expect(total).toBe(3);
  });
});

describe("the overview", () => {
  it("counts what is really in the database", async () => {
    expect((await getInventoryOverview(company.sales)).totals).toEqual({
      products: 0, warehouses: 0, available: 0, reserved: 0, lowStock: 0,
    });
    const [north, south, closed] = [await addWarehouse(company.admin), await addWarehouse(company.admin), await addWarehouse(company.admin)];
    await updateWarehouse(company.admin, closed, { active: false });
    const [plenty, few, archived] = [await addProduct(company.admin), await addProduct(company.admin), await addProduct(company.admin)];
    await adjust(company.admin, plenty, north, { quantity: 50 });
    await adjust(company.admin, plenty, south, { quantity: 20 });
    await adjust(company.admin, few, south, { quantity: 3 });
    await updateProduct(company.admin, archived, { status: "ARCHIVED" });

    const overview = await getInventoryOverview(company.sales);
    expect(overview.totals).toEqual({ products: 2, warehouses: 2, available: 73, reserved: 0, lowStock: 1 });
    expect(overview.lowStock.map(({ id }) => id)).toEqual([few]);
    expect(overview.recentMovements.map(({ quantityChange }) => quantityChange)).toEqual([3, 20, 50]);
    expect(overview.warehouses.map(({ available, products }) => [available, products])).toEqual([[50, 1], [23, 2], [0, 0]]);
  });
});

describe("warehouses", () => {
  it("keeps codes unique per company and refuses to close one that holds stock", async () => {
    const id = await addWarehouse(company.admin, "PUN-1");
    await expect(addWarehouse(company.admin, "PUN-1")).rejects.toMatchObject({ code: "CONFLICT" });
    const product = await addProduct(company.admin);
    await adjust(company.admin, product, id, { quantity: 1 });
    await expect(updateWarehouse(company.admin, id, { name: "Changed", active: false })).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await listWarehouses(company.sales)).toMatchObject([{ name: "Test Depot", active: true }]);
    await adjust(company.admin, product, id, { type: "DAMAGE", quantity: 1 });
    await updateWarehouse(company.admin, id, { active: false });
    expect(await listWarehouses(company.sales)).toMatchObject([{ active: false }]);

    const neighbour = await createCompany(`n-${crypto.randomUUID().slice(0, 8)}`);
    await addWarehouse(neighbour.admin, "PUN-1");
  });
});

describe("indexes", () => {
  it("creates the documented ones", async () => {
    const keys = async (name: string) =>
      (await mongoose.connection.collection(name).indexes())
        .slice(1)
        .map(({ key, unique, expireAfterSeconds }) => [Object.keys(key).join(), unique && "unique", expireAfterSeconds && "ttl"].filter(Boolean).join(" "));
    expect(await keys("products")).toEqual([
      "companyId,sku unique", "companyId,status,name,_id", "companyId,status,category,name,_id", "companyId,searchKeys",
    ]);
    expect(await keys("warehouses")).toEqual(["companyId,code unique"]);
    expect(await keys("inventory")).toEqual(["companyId,productId,warehouseId unique", "companyId,warehouseId,productId"]);
    expect(await keys("stockmovements")).toEqual([
      "companyId,createdAt,_id", "companyId,productId,createdAt,_id", "companyId,warehouseId,createdAt,_id",
      "companyId,type,createdAt,_id",
      "companyId,orderId,type,productId,warehouseId unique",
    ]);
    expect(await keys("idempotencykeys")).toEqual(["companyId,userId,key unique", "createdAt ttl"]);
  });

  it("reads one page of products or history without scanning the rest", async () => {
    const companyId = company.id;
    const id = () => new Types.ObjectId();
    await ProductModel.insertMany(
      Array.from({ length: 400 }, (_, index) => {
        const [name, sku] = [`${index < 20 ? "Teak" : "Plain"} item ${String(index).padStart(3, "0")}`, `EX-${index}`];
        return { companyId, sku, name, category: `C${index % 4}`, pricePaise: 1, reorderLevel: 1, searchKeys: buildSearchKeys(name, sku) };
      }),
    );
    const productId = id();
    await StockMovementModel.insertMany(
      Array.from({ length: 400 }, (_, index) => ({
        companyId, productId: index % 20 ? id() : productId, warehouseId: id(), userId: id(), type: "RECEIPT",
        previousQuantity: 0, quantityChange: 1, newQuantity: 1, reason: "Bulk", createdAt: new Date(index),
      })),
    );
    const examined = async (query: { explain: (level: "executionStats") => unknown }) =>
      ((await query.explain("executionStats")) as { executionStats: { totalDocsExamined: number } }).executionStats.totalDocsExamined;

    const active = scoped(company.admin, { status: "ACTIVE" as const });
    expect(await examined(ProductModel.find(active).sort({ name: 1, _id: 1 }).limit(25).lean())).toBe(25);
    expect(await examined(ProductModel.find({ ...active, ...searchFilter("teak") }).lean())).toBeLessThanOrEqual(20);
    expect(await examined(ProductModel.find({ ...active, category: "C1" }).lean())).toBe(100);
    const newest = { createdAt: -1, _id: -1 } as const;
    expect(await examined(StockMovementModel.find(scoped(company.admin)).sort(newest).limit(25).lean())).toBe(25);
    expect(await examined(StockMovementModel.find(scoped(company.admin, { productId })).sort(newest).limit(25).lean())).toBe(20);
    // Nothing of this type exists, so nothing should be read to find that out.
    expect(await examined(StockMovementModel.find(scoped(company.admin, { type: "DAMAGE" as const })).sort(newest).limit(25).lean())).toBe(0);
  });
});
