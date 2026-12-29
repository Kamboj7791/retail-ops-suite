import { Types } from "mongoose";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { ensureIndexes } from "@/server/db/ensure-indexes";
import { IdempotencyKeyModel } from "@/server/db/models/idempotency-key";
import { InventoryModel } from "@/server/db/models/inventory";
import { StockMovementModel } from "@/server/db/models/stock-movement";
import { scoped } from "@/server/db/tenant-scope";
import { listMovements } from "@/server/modules/inventory/movements";
import { updateProduct } from "@/server/modules/products/service";
import { updateWarehouse } from "@/server/modules/warehouses/service";
import { createCompany } from "../support/companies";
import { addProduct, addWarehouse, adjust, inventoryOf, movementsOf, newKey } from "../support/inventory";
import { setupTestDatabase } from "../support/test-database";

setupTestDatabase();
beforeAll(() => ensureIndexes());

let company: Awaited<ReturnType<typeof createCompany>>;
let product: string;
let warehouse: string;

// A new company per test, so nothing has to be deleted from the append-only history.
beforeEach(async () => {
  company = await createCompany(`c-${crypto.randomUUID().slice(0, 8)}`);
  product = await addProduct(company.admin);
  warehouse = await addWarehouse(company.admin);
});
afterEach(() => vi.restoreAllMocks());

const settled = async <T>(promises: Promise<T>[]) => {
  const results = await Promise.allSettled(promises);
  return {
    done: results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : [])),
    failed: results.flatMap((result) => (result.status === "rejected" ? [result.reason] : [])),
  };
};

describe("adjusting stock", () => {
  it("changes the stock and writes the full audit record", async () => {
    await adjust(company.admin, product, warehouse, { quantity: 40 });
    const result = await adjust(company.warehouse, product, warehouse, { type: "DAMAGE", quantity: 15, reason: "Dropped" });
    expect(result).toMatchObject({ previousQuantity: 40, quantityChange: -15, newQuantity: 25 });

    expect(await inventoryOf(company.admin)).toMatchObject([{ available: 25, reserved: 0 }]);
    const [, record] = await movementsOf(company.admin);
    expect(record).toEqual({
      _id: new Types.ObjectId(result.movementId),
      companyId: company.id,
      productId: new Types.ObjectId(product),
      warehouseId: new Types.ObjectId(warehouse),
      userId: company.warehouse.userId,
      type: "DAMAGE",
      previousQuantity: 40,
      quantityChange: -15,
      newQuantity: 25,
      previousReserved: 0,
      reservedChange: 0,
      newReserved: 0,
      reason: "Dropped",
      createdAt: expect.any(Date),
    });
  });

  it("refuses to go below zero and changes nothing", async () => {
    await expect(adjust(company.admin, product, warehouse, { type: "DAMAGE", quantity: 1 })).rejects.toMatchObject({
      code: "INSUFFICIENT_STOCK",
      details: { available: 0 },
    });
    await adjust(company.admin, product, warehouse, { quantity: 5 });
    await expect(adjust(company.admin, product, warehouse, { type: "DAMAGE", quantity: 6 })).rejects.toMatchObject({
      code: "INSUFFICIENT_STOCK",
      details: { available: 5 },
    });
    expect(await inventoryOf(company.admin)).toMatchObject([{ available: 5 }]);
    expect(await movementsOf(company.admin)).toHaveLength(1);
    await adjust(company.admin, product, warehouse, { type: "DAMAGE", quantity: 5 });
    expect(await inventoryOf(company.admin)).toMatchObject([{ available: 0 }]);
  });

  it("never touches reserved stock", async () => {
    await adjust(company.admin, product, warehouse, { quantity: 5 });
    await InventoryModel.updateOne(scoped(company.admin), { $set: { reserved: 7 } });
    await adjust(company.admin, product, warehouse, { quantity: 3 });
    await expect(adjust(company.admin, product, warehouse, { type: "DAMAGE", quantity: 9 })).rejects.toThrow("Only 8");
    expect(await inventoryOf(company.admin)).toMatchObject([{ available: 8, reserved: 7 }]);
  });

  it("refuses archived products and inactive warehouses", async () => {
    await updateProduct(company.admin, product, { status: "ARCHIVED" });
    await expect(adjust(company.admin, product, warehouse)).rejects.toMatchObject({ code: "CONFLICT" });
    await updateProduct(company.admin, product, { status: "ACTIVE" });
    await updateWarehouse(company.admin, warehouse, { active: false });
    await expect(adjust(company.admin, product, warehouse)).rejects.toMatchObject({ code: "CONFLICT" });
    expect(await inventoryOf(company.admin)).toEqual([]);
  });

  it("leaves no audit record behind when a later step fails", async () => {
    vi.spyOn(IdempotencyKeyModel, "updateOne").mockImplementationOnce(() => {
      throw new Error("disk full");
    });
    await expect(adjust(company.admin, product, warehouse)).rejects.toThrow("disk full");
    expect(await movementsOf(company.admin)).toEqual([]);
    expect(await inventoryOf(company.admin)).toEqual([]);
  });

  it("undoes the stock change when the audit record cannot be saved", async () => {
    await adjust(company.admin, product, warehouse, { quantity: 5 });
    vi.spyOn(StockMovementModel, "create").mockRejectedValueOnce(new Error("disk full"));
    const key = newKey();
    await expect(adjust(company.admin, product, warehouse, { quantity: 9 }, key)).rejects.toThrow("disk full");
    expect(await inventoryOf(company.admin)).toMatchObject([{ available: 5 }]);
    expect(await movementsOf(company.admin)).toHaveLength(1);
    // The key was rolled back too, so trying again works.
    expect(await adjust(company.admin, product, warehouse, { quantity: 9 }, key)).toMatchObject({ newQuantity: 14 });
  });
});

describe("simultaneous adjustments", () => {
  it("creates one record when the first deliveries arrive together", async () => {
    const { done, failed } = await settled(Array.from({ length: 6 }, () => adjust(company.admin, product, warehouse)));
    expect(failed).toEqual([]);
    expect(done.map(({ newQuantity }) => newQuantity).sort((a, b) => a - b)).toEqual([10, 20, 30, 40, 50, 60]);
    expect(await inventoryOf(company.admin)).toMatchObject([{ available: 60 }]);
  });

  it("gives the last units to only as many requests as there is stock for", async () => {
    await adjust(company.admin, product, warehouse, { quantity: 10 });
    const { done, failed } = await settled(
      Array.from({ length: 6 }, () => adjust(company.warehouse, product, warehouse, { type: "DAMAGE", quantity: 4 })),
    );
    expect(done).toHaveLength(2);
    expect(failed.map(({ code }) => code)).toEqual(Array(4).fill("INSUFFICIENT_STOCK"));
    expect(await inventoryOf(company.admin)).toMatchObject([{ available: 2 }]);

    // Each record continues exactly where the one before it ended.
    const chain = (await movementsOf(company.admin)).sort((a, b) => b.previousQuantity - a.previousQuantity);
    expect(chain.map(({ previousQuantity, newQuantity }) => [previousQuantity, newQuantity])).toEqual([
      [10, 6],
      [6, 2],
      [0, 10],
    ]);
  });
});

describe("repeated requests", () => {
  it("applies a request once, whether repeated later or at the same moment", async () => {
    const key = newKey();
    const first = await adjust(company.admin, product, warehouse, {}, key);
    expect(await adjust(company.admin, product, warehouse, {}, key)).toEqual(first);

    const together = newKey();
    const { done, failed } = await settled(
      Array.from({ length: 5 }, () => adjust(company.admin, product, warehouse, {}, together)),
    );
    expect(failed).toEqual([]);
    expect(new Set(done.map(({ movementId }) => movementId)).size).toBe(1);
    expect(await inventoryOf(company.admin)).toMatchObject([{ available: 20 }]);
    expect(await movementsOf(company.admin)).toHaveLength(2);
  });

  it("refuses a used key for a different change", async () => {
    const key = newKey();
    await adjust(company.admin, product, warehouse, {}, key);
    await expect(adjust(company.admin, product, warehouse, { quantity: 11 }, key)).rejects.toMatchObject({
      code: "IDEMPOTENCY_KEY_REUSED",
    });
    expect(await inventoryOf(company.admin)).toMatchObject([{ available: 10 }]);
  });

  it("keeps the keys of different users apart", async () => {
    const key = newKey();
    await adjust(company.admin, product, warehouse, {}, key);
    await adjust(company.warehouse, product, warehouse, {}, key);
    expect(await inventoryOf(company.admin)).toMatchObject([{ available: 20 }]);
    expect(await IdempotencyKeyModel.countDocuments(scoped(company.admin))).toBe(2);
  });
});

describe("database rules", () => {
  it("lets MongoDB itself refuse negative or fractional stock", async () => {
    await adjust(company.admin, product, warehouse, { quantity: 1 });
    for (const change of [{ available: -2 }, { reserved: -1 }, { available: 0.5 }]) {
      // The native collection skips every application rule.
      await expect(
        InventoryModel.collection.updateOne({ companyId: company.id }, { $inc: change }),
      ).rejects.toMatchObject({ code: 121 });
    }
    expect(await inventoryOf(company.admin)).toMatchObject([{ available: 1, reserved: 0 }]);
  });

  it("refuses to change or delete history", async () => {
    await adjust(company.admin, product, warehouse);
    const mine = scoped(company.admin);
    const [before] = await movementsOf(company.admin);
    const document = await StockMovementModel.findOne(mine).orFail();
    document.reason = "Rewritten";

    const attempts: (() => unknown)[] = [
      () => StockMovementModel.updateOne(mine, { reason: "Rewritten" }),
      () => StockMovementModel.updateMany(mine, { reason: "Rewritten" }),
      () => StockMovementModel.findOneAndUpdate(mine, { reason: "Rewritten" }),
      () => StockMovementModel.replaceOne(mine, before!),
      () => StockMovementModel.findOneAndReplace(mine, before!),
      () => StockMovementModel.deleteOne(mine),
      () => StockMovementModel.deleteMany(mine),
      () => StockMovementModel.findOneAndDelete(mine),
      () => StockMovementModel.bulkWrite([{ deleteMany: { filter: mine } }]),
      () => document.save(),
      () => document.deleteOne(),
    ];
    for (const attempt of attempts) {
      await expect((async () => attempt())(), attempt.toString()).rejects.toThrow("Audit records cannot be changed");
    }
    expect(await movementsOf(company.admin)).toEqual([before]);
  });

  it("refuses an audit record whose numbers do not add up", async () => {
    await expect(
      StockMovementModel.create({
        ...scoped(company.admin),
        productId: product,
        warehouseId: warehouse,
        userId: company.admin.userId,
        type: "RECEIPT",
        previousQuantity: 1,
        quantityChange: 1,
        newQuantity: 3,
        reason: "Wrong sum",
      }),
    ).rejects.toThrow("must equal");
  });
});

describe("history", () => {
  it("pages through every record once, even when times are equal and new ones arrive", async () => {
    const createdAt = new Date("2026-01-01T00:00:00Z");
    await StockMovementModel.insertMany(
      Array.from({ length: 7 }, (_, index) => ({
        ...scoped(company.admin),
        productId: product,
        warehouseId: warehouse,
        userId: company.admin.userId,
        type: "RECEIPT",
        previousQuantity: index,
        quantityChange: 1,
        newQuantity: index + 1,
        reason: "Same time",
        createdAt: index < 5 ? createdAt : new Date(createdAt.getTime() - index),
      })),
    );
    const seen: string[] = [];
    let after: string | undefined;
    for (let page = 0; page < 3; page += 1) {
      const { movements, next } = await listMovements(company.sales, { after }, 3);
      seen.push(...movements.map(({ id }) => id));
      after = next ?? undefined;
      if (page === 0) await adjust(company.admin, product, warehouse);
      expect(Boolean(next)).toBe(page < 2);
    }
    expect(seen).toHaveLength(7);
    expect(new Set(seen).size).toBe(7);
  });

  it("filters by product, warehouse and type, and names the people and places", async () => {
    const other = await addProduct(company.admin, { name: "Other" });
    const second = await addWarehouse(company.admin, "SECOND");
    await adjust(company.admin, product, warehouse);
    await adjust(company.admin, other, second);
    await adjust(company.warehouse, other, second, { type: "DAMAGE", quantity: 1 });

    const count = async (query: object) => (await listMovements(company.sales, query)).movements.length;
    expect(await count({})).toBe(3);
    expect(await count({ product })).toBe(1);
    expect(await count({ warehouse: second })).toBe(2);
    expect(await count({ warehouse: second, type: "DAMAGE" })).toBe(1);
    expect((await listMovements(company.sales, { type: "DAMAGE" })).movements[0]).toMatchObject({
      product: { id: other, name: "Other" },
      warehouse: { code: "SECOND" },
      user: company.warehouse.name,
    });
  });
});
