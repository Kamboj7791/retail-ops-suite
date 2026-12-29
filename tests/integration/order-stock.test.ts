import mongoose, { Types } from "mongoose";
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type OrderAction, reachedAt } from "@/lib/orders";
import type { RequestContext } from "@/server/auth/context";
import { ensureIndexes } from "@/server/db/ensure-indexes";
import { IdempotencyKeyModel } from "@/server/db/models/idempotency-key";
import { InventoryModel } from "@/server/db/models/inventory";
import { OrderModel } from "@/server/db/models/order";
import { StockMovementModel } from "@/server/db/models/stock-movement";
import { UserModel } from "@/server/db/models/user";
import { scoped } from "@/server/db/tenant-scope";
import { listMovements } from "@/server/modules/inventory/movements";
import { getOrder, listOrders } from "@/server/modules/orders/queries";
import { reconcileReservations } from "@/server/modules/orders/reconcile";
import { listOrdersSchema } from "@/server/modules/orders/schema";
import { updateProduct } from "@/server/modules/products/service";
import { updateWarehouse } from "@/server/modules/warehouses/service";
import { addProduct, addWarehouse, adjust, inventoryOf, movementsOf, newKey } from "../support/inventory";
import { act, actWith, advance, createShop, expectStockToAddUp, type Shop, storedOrder } from "../support/orders";
import { setupTestDatabase } from "../support/test-database";

setupTestDatabase();
beforeAll(() => ensureIndexes());

let shop: Shop;
beforeEach(async () => {
  shop = await createShop();
});
// Whatever a test did, the numbers must still add up.
afterEach(async () => {
  vi.restoreAllMocks();
  await expectStockToAddUp(shop.admin);
});

const settle = async <T>(promises: Promise<T>[]) => {
  const results = await Promise.allSettled(promises);
  return {
    done: results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : [])),
    failed: results.flatMap((result) => (result.status === "rejected" ? [result.reason] : [])),
  };
};
const stockOf = async (product = shop.product, warehouse = shop.warehouse) => {
  const row = await InventoryModel.findOne(
    scoped(shop.admin, { productId: new Types.ObjectId(product), warehouseId: new Types.ObjectId(warehouse) }),
  ).lean();
  return [row?.available, row?.reserved];
};
const orderMovements = async () =>
  (await movementsOf(shop.admin)).filter(({ orderId }) => orderId).map(({ type, quantityChange, reservedChange }) => [type, quantityChange, reservedChange]);
const submitted = async (items: { productId: string; quantity: number }[]) => {
  const { id } = await shop.order(shop.sales, { items });
  await act(shop.sales, id, "SUBMIT");
  return id;
};
const jars = (quantity: number) => submitted([{ productId: shop.product, quantity }]);
const approved = async (quantity: number) => {
  const id = await jars(quantity);
  await act(shop.admin, id, "APPROVE");
  return id;
};
/** Everything an order change could touch, to prove that nothing was. */
const everything = async (id: string) => ({
  order: await storedOrder(shop.admin, id),
  inventory: await inventoryOf(shop.admin),
  movements: await movementsOf(shop.admin),
  keys: await IdempotencyKeyModel.countDocuments(scoped(shop.admin)),
});

describe("the life of an order in stock", () => {
  it("reserves on approval, deducts once on dispatch, and records both", async () => {
    const id = await jars(30);
    expect(await stockOf()).toEqual([100, 0]);
    await act(shop.admin, id, "APPROVE");
    expect(await stockOf()).toEqual([70, 30]);
    await act(shop.staff, id, "PACK");
    expect(await stockOf()).toEqual([70, 30]);
    await actWith(shop.staff, id, "DISPATCH", { carrier: "BlueLine Cargo", reference: "LR-42" });
    expect(await stockOf()).toEqual([70, 0]);
    await act(shop.staff, id, "DELIVER");
    expect(await stockOf()).toEqual([70, 0]);

    expect(await orderMovements()).toEqual([["RESERVE", -30, 30], ["DISPATCH", 0, -30]]);
    const order = await storedOrder(shop.admin, id);
    expect(order).toMatchObject({
      status: "DELIVERED",
      shipment: { carrier: "BlueLine Cargo", reference: "LR-42" },
      packedItems: [{ productId: new Types.ObjectId(shop.product), quantity: 30 }],
    });
    expect(order.timeline.slice(3)).toMatchObject(
      (["PACK", "DISPATCH", "DELIVER"] as const).map((action) => ({ action, userId: shop.staff.userId, at: expect.any(Date) })),
    );
    expect((await listMovements(shop.sales, { type: "DISPATCH" })).movements).toMatchObject([
      { user: shop.staff.name, order: { id, number: order.number }, previousReserved: 30, newReserved: 0, newQuantity: 70 },
    ]);
  });

  it("changes nothing when an order is rejected, withdrawn or cancelled early", async () => {
    for (const action of ["REJECT", "WITHDRAW", "CANCEL"] as const) await act(shop.admin, await jars(5), action);
    expect(await stockOf()).toEqual([100, 0]);
    expect(await orderMovements()).toEqual([]);
  });

  it("releases on cancellation of an approved or packed order, with the reason", async () => {
    for (const steps of [["APPROVE"], ["APPROVE", "PACK"]] as OrderAction[][]) {
      const id = await jars(40);
      await advance(shop.admin, id, ...steps);
      expect(await stockOf()).toEqual([60, 40]);
      await actWith(shop.admin, id, "CANCEL", { reason: "Store closed down" });
      expect(await stockOf()).toEqual([100, 0]);
      expect((await storedOrder(shop.admin, id)).timeline.at(-1)).toMatchObject({ action: "CANCEL", reason: "Store closed down" });
      expect((await movementsOf(shop.admin)).at(-1)).toMatchObject({ type: "RELEASE", reason: "Store closed down", quantityChange: 40 });
    }
  });

  it("reserves every product or none", async () => {
    const lamp = await addProduct(shop.admin, { name: "Lamp" });
    await adjust(shop.admin, lamp, shop.warehouse, { quantity: 3 });
    const id = await submitted([{ productId: shop.product, quantity: 10 }, { productId: lamp, quantity: 4 }]);
    const before = await everything(id);
    await expect(act(shop.admin, id, "APPROVE")).rejects.toMatchObject({
      code: "INSUFFICIENT_STOCK",
      message: "Not enough stock in this warehouse: Lamp (needs 4, has 3).",
    });
    expect(await everything(id)).toEqual(before);
  });

  it("still completes an order whose product was archived, and keeps its warehouse open", async () => {
    const id = await approved(100);
    await updateProduct(shop.admin, shop.product, { status: "ARCHIVED" });
    await expect(updateWarehouse(shop.admin, shop.warehouse, { active: false })).rejects.toThrow("still holds stock");
    await advance(shop.staff, id, "PACK", "DISPATCH");
    expect(await stockOf()).toEqual([0, 0]);
  });
});

describe("packing and dispatch", () => {
  it("refuses any count that differs from the order", async () => {
    const lamp = await addProduct(shop.admin, { name: "Lamp" });
    await adjust(shop.admin, lamp, shop.warehouse, { quantity: 10 });
    const id = await submitted([{ productId: shop.product, quantity: 5 }, { productId: lamp, quantity: 2 }]);
    await act(shop.admin, id, "APPROVE");
    const before = await everything(id);
    const jar = { productId: shop.product, quantity: 5 };
    for (const [items, message] of [
      [[jar, { productId: lamp, quantity: 3 }], "Lamp (ordered 2, counted 3)"],
      [[jar, { productId: lamp, quantity: 1 }], "Lamp (ordered 2, counted 1)"],
      [[jar], "Lamp (ordered 2, counted 0)"],
      [[], "Jar (ordered 5, counted 0), Lamp"],
      [[jar, jar, { productId: lamp, quantity: 2 }], "once"],
      [[jar, { productId: new Types.ObjectId().toString(), quantity: 2 }], "not on the order"],
    ] as const) {
      await expect(actWith(shop.staff, id, "PACK", { items: [...items] })).rejects.toThrow(message);
    }
    expect(await everything(id)).toEqual(before);
  });

  it("needs a carrier even when the request check is skipped", async () => {
    const id = await approved(1);
    await act(shop.staff, id, "PACK");
    await expect(actWith(shop.staff, id, "DISPATCH", { carrier: undefined })).rejects.toThrow("carrier");
    expect(await stockOf()).toEqual([99, 1]);
  });

  it("keeps packed counts and the shipment out of reach afterwards", async () => {
    const id = await approved(1);
    await advance(shop.staff, id, "PACK", "DISPATCH");
    const mine = scoped(shop.admin, { _id: new Types.ObjectId(id) });
    for (const change of [{ packedItems: [] }, { "shipment.carrier": "Other" }, { problemItems: [] }]) {
      await expect(OrderModel.updateOne(mine, { $set: change })).rejects.toThrow("only change while");
    }
  });
});

describe("damaged and missing units", () => {
  it("flags the order without changing its status or stock", async () => {
    const id = await approved(10);
    const unusable = [{ productId: shop.product, quantity: 3 }];
    await actWith(shop.staff, id, "REPORT", { reason: "Three are cracked", unusable });
    expect(await getOrder(shop.staff, id)).toMatchObject({ status: "APPROVED", problem: unusable });
    expect(await stockOf()).toEqual([90, 10]);
    const flags = async () => (await listOrders(shop.staff, listOrdersSchema.parse({}))).orders.map(({ hasProblem }) => hasProblem);
    expect(await flags()).toEqual([true]);
    // Spare units replaced them, so the order could be packed after all.
    await adjust(shop.staff, shop.product, shop.warehouse, { type: "DAMAGE", quantity: 3 });
    await act(shop.staff, id, "PACK");
    expect(await flags()).toEqual([false]);
    expect(await stockOf()).toEqual([87, 10]);
    await act(shop.admin, id, "CANCEL", undefined, undefined, { unusable: undefined });
    expect(await stockOf()).toEqual([97, 0]);
  });

  it("removes them from stock in the same step that releases the rest", async () => {
    const id = await approved(100);
    await actWith(shop.staff, id, "REPORT", { unusable: [{ productId: shop.product, quantity: 30 }] });
    await actWith(shop.admin, id, "CANCEL", { unusable: [{ productId: shop.product, quantity: 30 }] });
    expect(await stockOf()).toEqual([70, 0]);
    expect(await orderMovements()).toEqual([["RESERVE", -100, 100], ["RELEASE", 70, -70], ["WRITE_OFF", 0, -30]]);
  });

  it("never lets another order have them, however the requests fall", async () => {
    for (let round = 0; round < 4; round += 1) {
      const before = (await stockOf())[0]!;
      const id = await approved(before);
      const waiting = await jars(before);
      const lost = [{ productId: shop.product, quantity: 1 }];
      // The second order needs every unit, including the damaged one.
      const { failed } = await settle([
        actWith(shop.admin, id, "CANCEL", { unusable: lost }),
        ...Array.from({ length: 4 }, () => act(shop.admin, waiting, "APPROVE")),
      ]);
      expect(failed.map(({ code }) => code)).toEqual(Array(4).fill("INSUFFICIENT_STOCK"));
      expect(await stockOf()).toEqual([before - 1, 0]);
    }
  });

  it("does not cancel before someone says what happened to reported units", async () => {
    const id = await approved(10);
    await act(shop.staff, id, "REPORT");
    const before = await everything(id);
    await expect(actWith(shop.admin, id, "CANCEL", { unusable: undefined })).rejects.toThrow("Say how many cannot be sold");
    expect(await everything(id)).toEqual(before);
    await actWith(shop.admin, id, "CANCEL", { unusable: [] });
    expect(await stockOf()).toEqual([100, 0]);
  });

  it("refuses more units than the order holds, and units of an order that holds none", async () => {
    const lost = (quantity: number) => ({ unusable: [{ productId: shop.product, quantity }] });
    const id = await approved(10);
    await expect(actWith(shop.staff, id, "REPORT", lost(11))).rejects.toThrow("only holds 10 of Jar");
    await expect(actWith(shop.admin, id, "CANCEL", lost(11))).rejects.toThrow("only holds 10 of Jar");
    await expect(actWith(shop.admin, await jars(5), "CANCEL", lost(1))).rejects.toThrow("holds no stock");
    await actWith(shop.admin, id, "CANCEL", lost(10));
    expect(await stockOf()).toEqual([90, 0]);
  });
});

describe("requests at the same moment", () => {
  it("gives the last units to one of two orders, and tells the other why", async () => {
    for (let round = 0; round < 5; round += 1) {
      const all = (await stockOf())[0]!;
      const ids = [await jars(all), await jars(all)];
      const { done, failed } = await settle(ids.map((id) => act(shop.admin, id, "APPROVE")));
      expect(done).toHaveLength(1);
      expect(failed).toMatchObject([{ code: "INSUFFICIENT_STOCK", message: `Not enough stock in this warehouse: Jar (needs ${all}, has 0).` }]);
      expect(await stockOf()).toEqual([0, all]);
      const winner = ids.find((id) => id === done[0]!.id)!;
      const loser = ids.find((id) => id !== winner)!;
      expect((await storedOrder(shop.admin, loser)).status).toBe("SUBMITTED");
      await act(shop.admin, winner, "CANCEL");
    }
  });

  it("approves exactly as many orders as there is stock for", async () => {
    const ids = [];
    for (let index = 0; index < 8; index += 1) ids.push(await jars(30));
    const { done, failed } = await settle(ids.map((id) => act(shop.admin, id, "APPROVE")));
    expect(done).toHaveLength(3);
    expect(failed.map(({ code }) => code)).toEqual(Array(5).fill("INSUFFICIENT_STOCK"));
    expect(await stockOf()).toEqual([10, 90]);
  });

  it("reserves whole orders when they share products in opposite order", async () => {
    const lamp = await addProduct(shop.admin, { name: "Lamp" });
    const vase = await addProduct(shop.admin, { name: "Vase" });
    for (const product of [lamp, vase]) await adjust(shop.admin, product, shop.warehouse, { quantity: 100 });
    const items = [shop.product, lamp, vase].map((productId) => ({ productId, quantity: 30 }));
    const ids = [];
    for (let index = 0; index < 6; index += 1) ids.push(await submitted(index % 2 ? items : items.toReversed()));
    const { done } = await settle(ids.map((id) => act(shop.admin, id, "APPROVE")));
    expect(done).toHaveLength(3);
    for (const product of [shop.product, lamp, vase]) expect(await stockOf(product)).toEqual([10, 90]);
  });

  it("does not sell units that are being written off", async () => {
    const id = await jars(100);
    const { done } = await settle<unknown>([
      act(shop.admin, id, "APPROVE"),
      adjust(shop.staff, shop.product, shop.warehouse, { type: "DAMAGE", quantity: 1 }),
    ]);
    expect(done).toHaveLength(1);
  });

  it.each([
    ["approval and cancellation", ["SUBMIT"], ["APPROVE", "CANCEL"]],
    ["packing and cancellation", ["SUBMIT", "APPROVE"], ["PACK", "CANCEL"]],
    ["dispatch and cancellation", ["SUBMIT", "APPROVE", "PACK"], ["DISPATCH", "CANCEL"]],
  ] as [string, OrderAction[], OrderAction[]][])("lets one of %s win", async (_, steps, rivals) => {
    for (let round = 0; round < 5; round += 1) {
      const { id } = await shop.order(shop.admin);
      await advance(shop.admin, id, ...steps);
      const { version } = await storedOrder(shop.admin, id);
      const { done, failed } = await settle(rivals.map((action) => act(shop.admin, id, action, version)));
      expect(done).toHaveLength(1);
      expect(failed).toMatchObject([{ code: "CONFLICT" }]);
      await expectStockToAddUp(shop.admin);
    }
  });
});

describe("repeated requests", () => {
  const STEPS: OrderAction[] = ["APPROVE", "PACK", "DISPATCH", "DELIVER"];

  it("changes stock once for one key, at the same moment or after a lost answer", async () => {
    const id = await jars(10);
    for (const action of STEPS) {
      const { version } = await storedOrder(shop.admin, id);
      const key = newKey();
      const { done, failed } = await settle(Array.from({ length: 4 }, () => act(shop.admin, id, action, version, key)));
      expect(failed).toEqual([]);
      // The answer got lost and the browser asks again.
      expect(await act(shop.admin, id, action, version, key)).toEqual(done[0]);
      expect((await storedOrder(shop.admin, id)).version).toBe(version + 1);
    }
    expect(await stockOf()).toEqual([90, 0]);
    expect(await orderMovements()).toHaveLength(2);

    const other = await approved(10);
    const { version } = await storedOrder(shop.admin, other);
    const key = newKey();
    await settle(Array.from({ length: 4 }, () => act(shop.admin, other, "CANCEL", version, key)));
    await act(shop.admin, other, "CANCEL", version, key);
    expect(await stockOf()).toEqual([90, 0]);
  });

  it("stops a repeat that arrives with a new key", async () => {
    const id = await jars(10);
    for (const action of STEPS) {
      const { version } = await storedOrder(shop.admin, id);
      const { done, failed } = await settle(Array.from({ length: 4 }, () => act(shop.admin, id, action, version)));
      expect(done).toHaveLength(1);
      expect(failed.map(({ code }) => code)).toEqual(Array(3).fill("CONFLICT"));
    }
    expect(await stockOf()).toEqual([90, 0]);
    expect(await orderMovements()).toHaveLength(2);
  });

  it("refuses a second movement of the same kind in the database itself", async () => {
    await approved(10);
    const { _id, ...movement } = (await movementsOf(shop.admin)).at(-1)!;
    expect(_id).toBeDefined();
    await expect(mongoose.connection.collection("stockmovements").insertOne(movement)).rejects.toMatchObject({ code: 11000 });
  });
});

describe("a failure in the middle", () => {
  const POINTS: [string, () => unknown][] = [
    ["the order update", () => vi.spyOn(OrderModel, "updateOne").mockImplementationOnce(fail)],
    ["the stock update", () => vi.spyOn(InventoryModel, "bulkWrite").mockImplementationOnce(fail)],
    ["the stock history", () => vi.spyOn(StockMovementModel, "insertMany").mockImplementationOnce(fail)],
    ["the saved answer", () => vi.spyOn(IdempotencyKeyModel, "updateOne").mockImplementationOnce(fail)],
  ];
  function fail(): never {
    throw new Error("connection lost");
  }

  it.each([
    ["reservation", ["SUBMIT"], "APPROVE"],
    ["cancellation", ["SUBMIT", "APPROVE"], "CANCEL"],
    ["dispatch", ["SUBMIT", "APPROVE", "PACK"], "DISPATCH"],
  ] as [string, OrderAction[], OrderAction][])("leaves nothing of a %s, and the same request works afterwards", async (_, steps, action) => {
    const { id } = await shop.order(shop.admin);
    await advance(shop.admin, id, ...steps);
    const before = await everything(id);
    const key = newKey();
    for (const [name, breakIt] of POINTS) {
      breakIt();
      await expect(act(shop.admin, id, action, before.order.version, key), name).rejects.toThrow("connection lost");
      expect(await everything(id), name).toEqual(before);
    }
    await act(shop.admin, id, action, before.order.version, key);
    expect((await storedOrder(shop.admin, id)).version).toBe(before.order.version + 1);
  });

  it("stops rather than using stock that belongs to another order", async () => {
    const [first, second] = [await approved(10), await approved(10)];
    await advance(shop.admin, first, "PACK");
    // Someone changed the stock behind the application's back.
    const native = InventoryModel.collection;
    await native.updateOne({ companyId: shop.id }, { $set: { reserved: 9 } });
    await expect(act(shop.admin, first, "DISPATCH")).rejects.toThrow("does not match the order");
    await expect(act(shop.admin, second, "CANCEL")).rejects.toThrow("does not match the order");
    await native.updateOne({ companyId: shop.id }, { $set: { reserved: 20 } });
  });
});

describe("orders approved before stock was reserved", () => {
  /** The state PR 4 left behind: approved in the history, with no trace in stock. */
  async function oldApproval(user: RequestContext, quantity: number, product = shop.product, at = new Date()) {
    const id = await submitted([{ productId: product, quantity }]);
    const step = { action: "APPROVE", from: "SUBMITTED", to: "APPROVED", userId: user.userId, at, reason: "" };
    await OrderModel.collection.updateOne(
      { _id: new Types.ObjectId(id) },
      { $set: { status: "APPROVED" }, $inc: { version: 1 }, $push: { timeline: step } } as object,
    );
    return id;
  }

  it("cannot be packed or take another order's stock, and can be cancelled", async () => {
    await approved(50);
    const old = await oldApproval(shop.admin, 20);
    expect(await getOrder(shop.staff, old)).toMatchObject({ holdsStock: false, actions: ["REPORT"] });
    await expect(act(shop.staff, old, "PACK")).rejects.toThrow("approved before stock was reserved");
    await act(shop.admin, old, "CANCEL");
    expect(await stockOf()).toEqual([50, 50]);
  });

  it("get stock oldest first, whole or not at all, with history and prices intact", async () => {
    const lamp = await addProduct(shop.admin, { name: "Lamp" });
    await adjust(shop.admin, lamp, shop.warehouse, { quantity: 5 });
    const normal = await approved(10);
    const first = await oldApproval(shop.admin, 60);
    const second = await oldApproval(shop.admin, 60);
    const third = await oldApproval(shop.admin, 5, lamp);
    const untouched = await jars(1);
    const before = await Promise.all([normal, second, untouched].map((id) => storedOrder(shop.admin, id)));
    const original = await storedOrder(shop.admin, first);

    const report = await reconcileReservations(shop.admin);
    expect(report.reserved).toEqual([original.number, (await storedOrder(shop.admin, third)).number]);
    expect(report.short).toEqual([
      { number: before[1]!.number, message: "Not enough stock in this warehouse: Jar (needs 60, has 30)." },
    ]);
    expect(await stockOf()).toEqual([30, 70]);
    expect(await stockOf(lamp)).toEqual([0, 5]);
    expect(await Promise.all([normal, second, untouched].map((id) => storedOrder(shop.admin, id)))).toEqual(before);

    const { timeline, version, updatedAt, ...rest } = await storedOrder(shop.admin, first);
    expect(updatedAt).toBeInstanceOf(Date);
    expect(original).toMatchObject(rest);
    expect(version).toBe(original.version + 1);
    expect(timeline.slice(0, -1)).toEqual(original.timeline);
    expect(timeline.at(-1)).toMatchObject({ action: "RESERVE", from: "APPROVED", to: "APPROVED" });

    // Again, twice at once: nothing is left to do but the order that is still short.
    for (const again of await Promise.all([reconcileReservations(shop.admin), reconcileReservations(shop.admin)])) {
      expect(again).toEqual({ reserved: [], short: report.short });
    }
    expect(await stockOf()).toEqual([30, 70]);

    await adjust(shop.admin, shop.product, shop.warehouse, { quantity: 30 });
    expect((await reconcileReservations(shop.admin)).reserved).toEqual([before[1]!.number]);
    await advance(shop.staff, first, "PACK", "DISPATCH");
    expect(await stockOf()).toEqual([0, 70]);
  });

  it("are reserved by the system, now, and only refer to the person who approved", async () => {
    const approvedAt = new Date("2026-01-05T10:00:00Z");
    const id = await oldApproval(shop.admin, 10, shop.product, approvedAt);
    const [approval, movements] = [(await storedOrder(shop.admin, id)).timeline.at(-1), await movementsOf(shop.admin)];
    expect(approval).toMatchObject({ action: "APPROVE", userId: shop.admin.userId, at: approvedAt });

    const start = Date.now();
    await reconcileReservations(shop.admin);
    await reconcileReservations(shop.admin);

    const { timeline } = await storedOrder(shop.admin, id);
    expect(timeline.at(-2)).toEqual(approval);
    const reason = expect.stringContaining("Legacy stock reservation");
    const bySystem = { userId: null, approvedBy: shop.admin.userId, reason };
    expect(timeline.at(-1)).toMatchObject({ action: "RESERVE", ...bySystem });
    expect(timeline.at(-1)!.at.getTime()).toBeGreaterThanOrEqual(start);

    const known = new Set(movements.map(({ _id }) => String(_id)));
    const after = await movementsOf(shop.admin);
    expect(after.filter(({ _id }) => known.has(String(_id)))).toEqual(movements);
    const added = after.filter(({ _id }) => !known.has(String(_id)));
    expect(added).toMatchObject([{ type: "RESERVE", ...bySystem }]);
    expect(added[0]!.createdAt.getTime()).toBeGreaterThanOrEqual(start);

    const { name } = await UserModel.findOne(scoped(shop.admin, { _id: shop.admin.userId })).orFail().lean();
    const shown = (await getOrder(shop.staff, id)).timeline;
    expect(shown.at(-2)).toMatchObject({ user: name, approvedBy: null, at: approvedAt.toISOString() });
    expect(shown.at(-1)).toMatchObject({ user: "System", approvedBy: name });
    expect(reachedAt(shown, "APPROVED")).toBe(approvedAt.toISOString());
    const { movements: listed } = await listMovements(shop.staff, { type: "RESERVE" });
    expect(listed).toMatchObject([{ user: "System", approvedBy: name }]);
  });

  it("are the only thing the system can put in either history", async () => {
    const id = await jars(5);
    const push = (step: object) =>
      OrderModel.updateOne(
        scoped(shop.admin, { _id: new Types.ObjectId(id) }),
        { $push: { timeline: { from: "SUBMITTED", to: "SUBMITTED", at: new Date(), ...step } } } as object,
        { runValidators: true },
      );
    const { userId } = shop.admin;
    await expect(push({ action: "APPROVE", userId: null })).rejects.toThrow("A user is required");
    await expect(push({ action: "APPROVE" })).rejects.toThrow("A user is required");
    await expect(push({ action: "RESERVE", userId, approvedBy: userId })).rejects.toThrow("A user is required");
    await expect(push({ action: "RESERVE", userId: null })).rejects.toThrow("A user is required");

    const move = (fields: object) =>
      StockMovementModel.create({
        ...scoped(shop.admin), productId: shop.product, warehouseId: shop.warehouse, reason: "Test",
        previousQuantity: 1, quantityChange: 0, newQuantity: 1, ...fields,
      });
    const orderId = new Types.ObjectId();
    await expect(move({ type: "RECEIPT" })).rejects.toThrow("A user is required");
    await expect(move({ type: "RESERVE", orderId })).rejects.toThrow("A user is required");
    await expect(move({ type: "DISPATCH", orderId, approvedBy: userId })).rejects.toThrow("A user is required");
    await expect(move({ type: "RESERVE", orderId, userId, approvedBy: userId })).rejects.toThrow("A user is required");
  });

  it("are reserved once when two runs and a cancellation meet", async () => {
    for (let round = 0; round < 4; round += 1) {
      const id = await oldApproval(shop.admin, 10);
      const { version } = await storedOrder(shop.admin, id);
      const { number } = await storedOrder(shop.admin, id);
      // The cancellation may lose. The two runs must both finish, and only one may reserve.
      const cancel = round % 2 ? act(shop.admin, id, "CANCEL", version).catch(() => null) : null;
      const runs = await Promise.all([reconcileReservations(shop.admin), reconcileReservations(shop.admin), cancel]);
      const reserved = runs.slice(0, 2).flatMap((run) => (run && "reserved" in run ? run.reserved : []));
      expect(reserved.length).toBeLessThanOrEqual(1);
      if (!cancel) expect(reserved).toEqual([number]);
      await expectStockToAddUp(shop.admin);
      const { status } = await storedOrder(shop.admin, id);
      if (status === "APPROVED") await act(shop.admin, id, "CANCEL");
      expect(await stockOf()).toEqual([100, 0]);
    }
  });

  it("leaves other companies alone", async () => {
    const id = await oldApproval(shop.admin, 10);
    const other = await createShop();
    expect(await reconcileReservations(other.admin)).toEqual({ reserved: [], short: [] });
    expect((await getOrder(shop.admin, id)).holdsStock).toBe(false);
  });
});

it("only uses stock of the order's own warehouse", async () => {
  const elsewhere = await addWarehouse(shop.admin);
  await adjust(shop.admin, shop.product, elsewhere, { quantity: 500 });
  await expect(act(shop.admin, await jars(101), "APPROVE")).rejects.toMatchObject({ code: "INSUFFICIENT_STOCK" });
  await approved(100);
  expect(await stockOf(shop.product, elsewhere)).toEqual([500, 0]);
});
