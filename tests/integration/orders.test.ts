import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { type OrderAction, ORDER_ACTIONS, type OrderStatus } from "@/lib/orders";
import type { RequestContext } from "@/server/auth/context";
import { ensureIndexes } from "@/server/db/ensure-indexes";
import { CompanyModel } from "@/server/db/models/company";
import { IdempotencyKeyModel } from "@/server/db/models/idempotency-key";
import { type Order, OrderModel } from "@/server/db/models/order";
import { scoped } from "@/server/db/tenant-scope";
import { updateCustomer } from "@/server/modules/customers/service";
import { updateDraft } from "@/server/modules/orders/drafts";
import { getOrder } from "@/server/modules/orders/queries";
import { updateDraftSchema } from "@/server/modules/orders/schema";
import { updateProduct } from "@/server/modules/products/service";
import { updateWarehouse } from "@/server/modules/warehouses/service";
import { addProduct, addWarehouse, adjust, inventoryOf, movementsOf, newKey } from "../support/inventory";
import { act, ADDRESS, createShop, type Shop, storedOrder } from "../support/orders";
import { setupTestDatabase } from "../support/test-database";

setupTestDatabase();
beforeAll(() => ensureIndexes());

let shop: Shop;
beforeEach(async () => {
  shop = await createShop();
});
afterEach(() => vi.restoreAllMocks());

const edit = (user: RequestContext, id: string, version: number, changes: Record<string, unknown> = {}, key = newKey()) =>
  updateDraft(user, id, key, updateDraftSchema.parse({ ...shop.content(changes), version }));
const orderCount = () => OrderModel.countDocuments(scoped(shop.admin));
const settle = async <T>(promises: Promise<T>[]) => {
  const results = await Promise.allSettled(promises);
  return {
    done: results.flatMap((result) => (result.status === "fulfilled" ? [result.value] : [])),
    failed: results.flatMap((result) => (result.status === "rejected" ? [result.reason] : [])),
  };
};

describe("creating orders", () => {
  it("takes prices, tax and customer details from the database", async () => {
    const lamp = await addProduct(shop.admin, { name: "Lamp", sku: "LMP-1", pricePaise: 33_333, taxRateBps: 500 });
    const { id, number } = await shop.order(shop.sales, {
      items: [{ productId: shop.product, quantity: 2 }, { productId: lamp, quantity: 3 }],
      discountBps: 1000,
      notes: "Deliver before noon",
    });
    expect(number).toBe("SO-000001");
    expect(await storedOrder(shop.admin, id)).toMatchObject({
      status: "DRAFT",
      version: 1,
      customer: { name: "Corner Store", phone: "+910000000001", shippingAddress: ADDRESS },
      notes: "Deliver before noon",
      items: [
        { name: "Jar", unitPricePaise: 10_000, taxRateBps: 1800, quantity: 2, grossPaise: 20_000, discountPaise: 2000, taxPaise: 3240, totalPaise: 21_240 },
        { sku: "LMP-1", unitPricePaise: 33_333, taxRateBps: 500, quantity: 3, grossPaise: 99_999, discountPaise: 10_000, taxPaise: 4500, totalPaise: 94_499 },
      ],
      subtotalPaise: 119_999,
      discountPaise: 12_000,
      taxPaise: 7740,
      totalPaise: 115_739,
      timeline: [{ action: "CREATE", from: null, to: "DRAFT", userId: shop.sales.userId, at: expect.any(Date) }],
    });
  });

  it("merges repeated products into one line", async () => {
    const item = { productId: shop.product, quantity: 2 };
    const { id } = await shop.order(shop.sales, { items: [item, { ...item, productId: shop.product.toUpperCase(), quantity: 5 }] });
    expect((await storedOrder(shop.admin, id)).items).toMatchObject([{ quantity: 7, grossPaise: 70_000 }]);
  });

  it("refuses archived customers and products, inactive warehouses and oversized lines", async () => {
    const costly = await addProduct(shop.admin, { pricePaise: 90_000_000_000 });
    await expect(shop.order(shop.sales, { items: [{ productId: costly, quantity: 2 }] })).rejects.toThrow("too large");
    const empty = await addWarehouse(shop.admin);
    await updateWarehouse(shop.admin, empty, { active: false });
    await expect(shop.order(shop.sales, { warehouseId: empty })).rejects.toThrow("inactive");
    await updateProduct(shop.admin, shop.product, { status: "ARCHIVED" });
    await expect(shop.order()).rejects.toThrow("Jar is archived");
    await updateProduct(shop.admin, shop.product, { status: "ACTIVE" });
    await updateCustomer(shop.admin, shop.customer, { status: "ARCHIVED" });
    await expect(shop.order()).rejects.toThrow("customer is archived");
    expect(await orderCount()).toBe(0);
  });
});

describe("order numbers", () => {
  it("are unique and without gaps when many orders are created together", async () => {
    const { done, failed } = await settle(Array.from({ length: 12 }, () => shop.order()));
    expect(failed).toEqual([]);
    expect(done.map(({ number }) => number).sort()).toEqual(
      Array.from({ length: 12 }, (_, index) => `SO-${String(index + 1).padStart(6, "0")}`),
    );
  });

  it("count per company and do not use up a number for a failed order", async () => {
    await shop.order();
    vi.spyOn(OrderModel, "create").mockRejectedValueOnce(new Error("disk full"));
    await expect(shop.order()).rejects.toThrow("disk full");
    expect((await shop.order()).number).toBe("SO-000002");
    expect((await (await createShop()).order()).number).toBe("SO-000001");
  });

  it("are unique in the database itself", async () => {
    const { id } = await shop.order();
    const copy: Partial<Order & { _id: unknown }> = { ...(await storedOrder(shop.admin, id)) };
    delete copy._id;
    await expect(OrderModel.collection.insertOne(copy as never)).rejects.toMatchObject({ code: 11000 });
  });
});

describe("editing drafts", () => {
  it("replaces the contents at today's prices and leaves the timeline alone", async () => {
    const { id, version } = await shop.order();
    await updateProduct(shop.admin, shop.product, { pricePaise: 20_000 });
    await edit(shop.sales, id, version, { items: [{ productId: shop.product, quantity: 1 }] });
    const order = await storedOrder(shop.admin, id);
    expect(order).toMatchObject({ version: 2, number: "SO-000001", subtotalPaise: 20_000, totalPaise: 23_600 });
    expect(order.timeline).toHaveLength(1);
  });

  it("refuses someone else's draft, an old version and anything but a draft", async () => {
    const { id } = await shop.order(shop.admin);
    await expect(edit(shop.sales, id, 1)).rejects.toMatchObject({ code: "FORBIDDEN" });
    const own = await shop.order(shop.sales);
    await edit(shop.admin, own.id, 1);
    await expect(edit(shop.sales, own.id, 1)).rejects.toMatchObject({ code: "CONFLICT" });
    await act(shop.sales, own.id, "SUBMIT");
    await expect(edit(shop.sales, own.id, 3)).rejects.toThrow("Only a draft can be edited");
  });

  it("lets only one of two simultaneous edits through", async () => {
    const { id } = await shop.order();
    const { done, failed } = await settle(
      [1, 2, 3].map((quantity) => edit(shop.sales, id, 1, { items: [{ productId: shop.product, quantity }] })),
    );
    expect(done).toHaveLength(1);
    expect(failed.map(({ code }) => code)).toEqual(["CONFLICT", "CONFLICT"]);
    expect((await storedOrder(shop.admin, id)).version).toBe(2);
  });
});

describe("the workflow", () => {
  const PATHS: Partial<Record<OrderStatus, OrderAction[]>> = {
    DRAFT: [],
    SUBMITTED: ["SUBMIT"],
    APPROVED: ["SUBMIT", "APPROVE"],
    REJECTED: ["SUBMIT", "REJECT"],
    CANCELLED: ["CANCEL"],
  };
  /** Written out by hand on purpose: a change to the rules must be made twice. */
  const ALLOWED: Record<string, Partial<Record<OrderAction, OrderStatus>>> = {
    DRAFT: { SUBMIT: "SUBMITTED", CANCEL: "CANCELLED" },
    SUBMITTED: { WITHDRAW: "DRAFT", CANCEL: "CANCELLED", APPROVE: "APPROVED", REJECT: "REJECTED" },
  };

  it.each(Object.keys(PATHS) as OrderStatus[])("allows exactly the listed changes from %s", async (status) => {
    for (const action of ORDER_ACTIONS) {
      const { id } = await shop.order(shop.admin);
      for (const step of PATHS[status]!) await act(shop.admin, id, step);
      const before = await storedOrder(shop.admin, id);
      const target = ALLOWED[status]?.[action];
      if (target) {
        await act(shop.admin, id, action);
        const after = await storedOrder(shop.admin, id);
        expect(after).toMatchObject({ status: target, version: before.version + 1 });
        expect(after.timeline.slice(0, -1)).toEqual(before.timeline);
        expect(after.timeline.at(-1)).toMatchObject({ action, from: status, to: target, userId: shop.admin.userId });
      } else {
        await expect(act(shop.admin, id, action), `${status} ${action}`).rejects.toMatchObject({ code: "CONFLICT" });
        expect(await storedOrder(shop.admin, id)).toEqual(before);
      }
    }
  });

  it("refuses statuses that belong to later work for every action", async () => {
    for (const status of ["PACKED", "DISPATCHED", "DELIVERED"] as const) {
      const { id } = await shop.order(shop.admin);
      await OrderModel.collection.updateOne({ _id: (await storedOrder(shop.admin, id))._id }, { $set: { status } });
      for (const action of ORDER_ACTIONS) await expect(act(shop.admin, id, action)).rejects.toMatchObject({ code: "CONFLICT" });
      expect((await getOrder(shop.admin, id)).actions).toEqual([]);
    }
  });

  it("gives each role only its own actions", async () => {
    const mine = await shop.order(shop.sales);
    const other = await shop.order(shop.admin);
    for (const { id } of [mine, other]) await act(shop.admin, id, "SUBMIT");

    expect((await getOrder(shop.sales, mine.id)).actions).toEqual(["WITHDRAW", "CANCEL"]);
    expect((await getOrder(shop.sales, other.id)).actions).toEqual([]);
    expect((await getOrder(shop.admin, mine.id)).actions).toEqual(["WITHDRAW", "CANCEL", "APPROVE", "REJECT"]);
    for (const action of ["APPROVE", "REJECT"] as const) {
      await expect(act(shop.sales, mine.id, action)).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    for (const action of ["WITHDRAW", "CANCEL"] as const) {
      await expect(act(shop.sales, other.id, action)).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    for (const action of ORDER_ACTIONS) {
      await expect(act(shop.staff, mine.id, action, 1)).rejects.toMatchObject({ code: "FORBIDDEN" });
    }
    // One admin may approve their own order.
    await act(shop.admin, other.id, "APPROVE");
  });

  it("does not approve a version the admin has not seen", async () => {
    const { id } = await shop.order();
    const seen = await act(shop.sales, id, "SUBMIT");
    await act(shop.sales, id, "WITHDRAW");
    await edit(shop.sales, id, seen.version + 1, { items: [{ productId: shop.product, quantity: 90 }] });
    await act(shop.sales, id, "SUBMIT");
    await expect(act(shop.admin, id, "APPROVE", seen.version)).rejects.toThrow("changed since you opened it");
    expect((await storedOrder(shop.admin, id)).status).toBe("SUBMITTED");
  });

  it("lets one of approve, reject and withdraw win when they happen together", async () => {
    for (let round = 0; round < 3; round += 1) {
      const { id } = await shop.order();
      const { version } = await act(shop.sales, id, "SUBMIT");
      const { done, failed } = await settle([
        act(shop.admin, id, "APPROVE", version),
        act(shop.admin, id, "REJECT", version),
        act(shop.sales, id, "WITHDRAW", version),
      ]);
      expect(done).toHaveLength(1);
      expect(failed.map(({ code }) => code)).toEqual(["CONFLICT", "CONFLICT"]);
      expect((await storedOrder(shop.admin, id)).timeline).toHaveLength(3);
    }
  });
});

describe("what is agreed at submission", () => {
  it("stops when a price or tax rate changed, until the draft is saved again", async () => {
    const { id } = await shop.order();
    for (const change of [{ pricePaise: 12_000 }, { taxRateBps: 500 }]) {
      await updateProduct(shop.admin, shop.product, change);
      const { version } = await storedOrder(shop.admin, id);
      await expect(act(shop.sales, id, "SUBMIT")).rejects.toThrow("changed since this draft was saved: Jar");
      await edit(shop.sales, id, version);
    }
    await act(shop.sales, id, "SUBMIT");
    expect(await storedOrder(shop.admin, id)).toMatchObject({ status: "SUBMITTED", totalPaise: 25_200 });
  });

  it("keeps price, tax and customer when they change later", async () => {
    const { id } = await shop.order();
    // The latest customer details are copied at the moment of submission.
    await updateCustomer(shop.admin, shop.customer, { name: "Corner Store West" });
    await act(shop.sales, id, "SUBMIT");
    const agreed = await storedOrder(shop.admin, id);
    expect(agreed.customer.name).toBe("Corner Store West");

    await updateProduct(shop.admin, shop.product, { pricePaise: 1, taxRateBps: 0, name: "Renamed" });
    await updateCustomer(shop.admin, shop.customer, { name: "Other", shippingAddress: { ...ADDRESS, city: "Nashik" } });
    await act(shop.admin, id, "APPROVE");
    const { status, version, timeline, updatedAt, ...rest } = await storedOrder(shop.admin, id);
    expect({ status, version, steps: timeline.length }).toEqual({ status: "APPROVED", version: 3, steps: 3 });
    expect(updatedAt).toBeInstanceOf(Date);
    expect(agreed).toMatchObject(rest);
  });

  it("refuses to change agreed contents, history or the order itself behind the service", async () => {
    const { id } = await shop.order();
    await act(shop.sales, id, "SUBMIT");
    const before = await storedOrder(shop.admin, id);
    const mine = scoped(shop.admin, { _id: before._id });
    const document = await OrderModel.findOne(mine).orFail();
    const attempts: (() => unknown)[] = [
      () => OrderModel.updateOne(mine, { $set: { totalPaise: 1 } }),
      () => OrderModel.updateOne(mine, { totalPaise: 1 }),
      () => OrderModel.updateOne(mine, { $set: { "items.0.unitPricePaise": 1 } }),
      () => OrderModel.updateMany({ ...mine, status: "SUBMITTED" }, { $inc: { totalPaise: 1 } }),
      () => OrderModel.findOneAndUpdate(mine, { $set: { "customer.name": "x" } }),
      () => OrderModel.updateOne(mine, { $set: { timeline: [] } }),
      () => OrderModel.updateOne({ ...mine, status: "DRAFT" }, { $pop: { timeline: 1 } }),
      () => OrderModel.updateOne(mine, { $set: { "timeline.0.reason": "x" } }),
      () => OrderModel.replaceOne(mine, before),
      () => OrderModel.deleteOne(mine),
      () => OrderModel.deleteMany(mine),
      () => OrderModel.findOneAndDelete(mine),
      () => OrderModel.bulkWrite([{ updateOne: { filter: mine, update: { $set: { totalPaise: 1 } } } }]),
      () => document.set({ notes: "x" }).save(),
      () => document.deleteOne(),
    ];
    for (const attempt of attempts) {
      await expect((async () => attempt())(), attempt.toString()).rejects.toThrow(/only change while|cannot be|updateOne, which/);
    }
    expect(await storedOrder(shop.admin, id)).toEqual(before);
  });
});

describe("stock", () => {
  it("warns at submission by showing stock, and refuses approval when it is short", async () => {
    const lamp = await addProduct(shop.admin, { name: "Lamp" });
    const elsewhere = await addWarehouse(shop.admin);
    await adjust(shop.admin, lamp, elsewhere, { quantity: 50 });
    const { id } = await shop.order(shop.sales, {
      items: [{ productId: shop.product, quantity: 100 }, { productId: lamp, quantity: 1 }],
    });
    await act(shop.sales, id, "SUBMIT");
    expect((await getOrder(shop.sales, id)).items.map(({ available }) => available)).toEqual([100, 0]);

    // Stock in another warehouse does not count.
    await expect(act(shop.admin, id, "APPROVE")).rejects.toMatchObject({
      code: "INSUFFICIENT_STOCK",
      message: "Not enough stock in this warehouse: Lamp (needs 1, has 0).",
      details: { items: [{ productId: lamp, quantity: 1, available: 0 }] },
    });
    expect((await storedOrder(shop.admin, id)).status).toBe("SUBMITTED");
    await adjust(shop.admin, lamp, shop.warehouse, { quantity: 1 });
    await act(shop.admin, id, "APPROVE");
  });

  it("is never changed by an order, and is not reserved yet", async () => {
    const before = [await inventoryOf(shop.admin), await movementsOf(shop.admin)];
    const ids: string[] = [];
    for (let index = 0; index < 2; index += 1) {
      const { id } = await shop.order(shop.sales, { items: [{ productId: shop.product, quantity: 100 }] });
      await act(shop.sales, id, "SUBMIT");
      await act(shop.admin, id, "APPROVE");
      ids.push(id);
    }
    // Known limit until reservations exist: both orders for the same 100 units are approved.
    expect(ids).toHaveLength(2);
    expect([await inventoryOf(shop.admin), await movementsOf(shop.admin)]).toEqual(before);
  });
});

describe("repeated requests", () => {
  it("creates one order for the same key, later or at the same moment", async () => {
    const key = newKey();
    const { done, failed } = await settle(Array.from({ length: 5 }, () => shop.order(shop.sales, {}, key)));
    expect(failed).toEqual([]);
    expect(await shop.order(shop.sales, {}, key)).toEqual(done[0]);
    expect(new Set(done.map(({ id }) => id)).size).toBe(1);
    expect(await orderCount()).toBe(1);
    await expect(shop.order(shop.sales, { notes: "Different" }, key)).rejects.toMatchObject({ code: "IDEMPOTENCY_KEY_REUSED" });
  });

  it("applies a repeated change once, and answers it the same way", async () => {
    const { id } = await shop.order();
    const { version } = await act(shop.sales, id, "SUBMIT");
    const key = newKey();
    const { done, failed } = await settle(Array.from({ length: 5 }, () => act(shop.admin, id, "APPROVE", version, key)));
    expect(failed).toEqual([]);
    expect(done).toEqual(Array(5).fill({ id, number: "SO-000001", version: version + 1 }));
    // A double click that made two keys is stopped by the status.
    await expect(act(shop.admin, id, "APPROVE", version)).rejects.toMatchObject({ code: "CONFLICT" });
    expect((await storedOrder(shop.admin, id)).timeline).toHaveLength(3);
  });

  it("leaves nothing behind when the last step fails, and the same key works afterwards", async () => {
    const key = newKey();
    const failOnce = () =>
      vi.spyOn(IdempotencyKeyModel, "updateOne").mockImplementationOnce(() => {
        throw new Error("disk full");
      });
    failOnce();
    await expect(shop.order(shop.sales, {}, key)).rejects.toThrow("disk full");
    expect(await orderCount()).toBe(0);
    expect((await CompanyModel.findById(shop.id).lean())?.lastOrderNumber).toBe(0);

    const { id } = await shop.order(shop.sales, {}, key);
    failOnce();
    await expect(act(shop.sales, id, "SUBMIT", 1, `${key}-submit`)).rejects.toThrow("disk full");
    expect(await storedOrder(shop.admin, id)).toMatchObject({ status: "DRAFT", version: 1 });
    await act(shop.sales, id, "SUBMIT", 1, `${key}-submit`);
  });
});
