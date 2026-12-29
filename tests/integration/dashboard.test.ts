import { Types } from "mongoose";
import { beforeAll, describe, expect, it } from "vitest";
import { GET } from "@/app/api/v1/dashboard/route";
import type { OrderStatus } from "@/lib/orders";
import type { RequestContext } from "@/server/auth/context";
import { ensureIndexes } from "@/server/db/ensure-indexes";
import { OrderModel } from "@/server/db/models/order";
import { StockMovementModel } from "@/server/db/models/stock-movement";
import { scoped } from "@/server/db/tenant-scope";
import { DAY_MS, startOfDay } from "@/server/modules/days";
import { type Dashboard, getDashboard } from "@/server/modules/dashboard/service";
import { getRunOut } from "@/server/modules/inventory/run-out";
import { getSales } from "@/server/modules/orders/reports";
import { updateProduct } from "@/server/modules/products/service";
import { createCompany, PASSWORD } from "../support/companies";
import { addProduct, adjust } from "../support/inventory";
import { act, advance, createShop, type Shop } from "../support/orders";
import { actAs, signIn } from "../support/sign-in";
import { setupTestDatabase } from "../support/test-database";

setupTestDatabase();
beforeAll(() => ensureIndexes());

/** An order of `quantity` jars, worth quantity x ₹118, brought to a status by the real workflow. */
async function orderIn(shop: Shop, status: OrderStatus, quantity: number) {
  const { id } = await shop.order(shop.sales, { items: [{ productId: shop.product, quantity }] });
  const path = ["SUBMIT", "APPROVE", "PACK", "DISPATCH", "DELIVER"] as const;
  const steps: Partial<Record<OrderStatus, number>> = { SUBMITTED: 1, APPROVED: 2, PACKED: 3, DISPATCHED: 4, DELIVERED: 5 };
  await advance(shop.admin, id, ...path.slice(0, steps[status] ?? 1));
  if (status === "REJECTED") await act(shop.admin, id, "REJECT");
  if (status === "CANCELLED") await act(shop.admin, id, "CANCEL");
  return id;
}
/** Past the model, which keeps creation dates fixed. */
const backdate = (id: string, createdAt: Date) =>
  OrderModel.collection.updateOne({ _id: new Types.ObjectId(id) }, { $set: { createdAt } });

describe("order value", () => {
  it("counts approved to delivered with GST, shows draft and submitted apart, and ignores the rest", async () => {
    const shop = await createShop();
    await shop.order(shop.sales, { items: [{ productId: shop.product, quantity: 1 }] });
    const quantities: [OrderStatus, number][] = [
      ["SUBMITTED", 2], ["APPROVED", 3], ["PACKED", 4], ["DISPATCHED", 5], ["DELIVERED", 6], ["REJECTED", 7], ["CANCELLED", 8],
    ];
    for (const [status, quantity] of quantities) await orderIn(shop, status, quantity);

    const { orders, sales } = await getDashboard(shop.sales, 30);
    const worth = (jars: number) => jars * 11_800;
    expect(orders.value).toEqual({ salesPaise: worth(3 + 4 + 5 + 6), pendingPaise: worth(1 + 2) });
    expect(orders.byStatus).toEqual(
      ([["DRAFT", 1], ...quantities] as [OrderStatus, number][]).map(([status, jars]) => ({ status, count: 1, valuePaise: worth(jars) })),
    );
    expect(sales).toMatchObject({ orders: 4, valuePaise: worth(18), previousPaise: 0 });
    expect(sales!.topProducts).toEqual([{ id: shop.product, sku: expect.any(String), name: "Jar", units: 18, valuePaise: worth(18) }]);
  });

  it("puts orders on their day in India, and compares with the days before", async () => {
    const shop = await createShop();
    const midnight = startOfDay(new Date(), 6);
    await backdate(await orderIn(shop, "APPROVED", 1), midnight);
    await backdate(await orderIn(shop, "APPROVED", 2), new Date(midnight.getTime() - 1));
    await backdate(await orderIn(shop, "APPROVED", 4), startOfDay(new Date(), 13));
    await backdate(await orderIn(shop, "APPROVED", 8), new Date(startOfDay(new Date(), 13).getTime() - 1));

    const week = await getSales(shop.admin, 7);
    expect(week).toMatchObject({ orders: 1, valuePaise: 11_800, previousPaise: 6 * 11_800 });
    expect(week.trend).toHaveLength(7);
    expect(week.trend[0]).toMatchObject({ orders: 1, valuePaise: 11_800 });
    expect(week.trend.slice(1).every(({ orders, valuePaise }) => orders === 0 && valuePaise === 0)).toBe(true);
    expect(await getSales(shop.admin, 30)).toMatchObject({ orders: 4, valuePaise: 15 * 11_800 });
  });

  it("ranks products by value and keeps to the requested number", async () => {
    const shop = await createShop();
    const lamp = await addProduct(shop.admin, { name: "Lamp", pricePaise: 90_000 });
    await adjust(shop.admin, lamp, shop.warehouse, { quantity: 5 });
    const items = [{ productId: shop.product, quantity: 4 }, { productId: lamp, quantity: 1 }];
    const { id } = await shop.order(shop.sales, { items });
    await advance(shop.admin, id, "SUBMIT", "APPROVE");
    expect((await getSales(shop.admin, 7)).topProducts.map(({ name, units }) => [name, units])).toEqual([["Lamp", 1], ["Jar", 4]]);
    expect((await getSales(shop.admin, 7, 1)).topProducts).toHaveLength(1);
  });
});

describe("products that run out first", () => {
  const dispatched = (user: RequestContext, warehouseId: string, productId: string, units: number, createdAt = new Date()) =>
    StockMovementModel.create({
      ...scoped(user), productId, warehouseId, userId: user.userId, type: "DISPATCH", orderId: new Types.ObjectId(), orderNumber: "SO-1",
      previousQuantity: 0, quantityChange: 0, newQuantity: 0,
      previousReserved: units, reservedChange: -units, newReserved: 0, reason: "Order dispatched", createdAt,
    });

  it("divides available stock by the average daily dispatches of 30 days", async () => {
    const shop = await createShop();
    const add = async (name: string, available: number) => {
      const id = await addProduct(shop.admin, { name });
      if (available) await adjust(shop.admin, id, shop.warehouse, { quantity: available });
      return id;
    };
    const [soon, later, gone, idle, archived] = [
      await add("Soon", 20), await add("Later", 90), await add("Gone", 0), await add("Idle", 1), await add("Archived", 1),
    ];
    await dispatched(shop.admin, shop.warehouse, soon, 100);
    await dispatched(shop.admin, shop.warehouse, soon, 200, new Date(Date.now() - 29 * DAY_MS));
    await dispatched(shop.admin, shop.warehouse, soon, 9000, new Date(Date.now() - 31 * DAY_MS));
    await dispatched(shop.admin, shop.warehouse, later, 30);
    await dispatched(shop.admin, shop.warehouse, gone, 30);
    await dispatched(shop.admin, shop.warehouse, archived, 300);
    await dispatched(shop.admin, shop.warehouse, idle, 30, new Date(Date.now() - 40 * DAY_MS));
    await updateProduct(shop.admin, archived, { status: "ARCHIVED" });

    expect((await getRunOut(shop.staff, 10)).map(({ name, available, perDay, daysLeft }) => [name, available, perDay, daysLeft])).toEqual([
      ["Gone", 0, 1, 0], ["Soon", 20, 10, 2], ["Later", 90, 1, 90],
    ]);
    expect(await getRunOut(shop.staff, 1)).toHaveLength(1);
  });

  it("does not count stock that is reserved", async () => {
    const shop = await createShop();
    await orderIn(shop, "DISPATCHED", 30);
    await orderIn(shop, "APPROVED", 60);
    expect(await getRunOut(shop.admin, 5)).toMatchObject([{ name: "Jar", available: 10, perDay: 1, daysLeft: 10 }]);
  });
});

describe("who sees what", () => {
  const read = async (user: { email: string } | null, query = "") => {
    actAs(user ? (await signIn(user.email, PASSWORD)).cookie : undefined);
    const response = await GET(new Request(`http://localhost:3000/api/v1/dashboard${query}`), { params: Promise.resolve({}) });
    return { status: response.status, body: (await response.json()) as Dashboard };
  };

  it("needs a sign-in and a known period", async () => {
    const shop = await createShop();
    expect((await read(null)).status).toBe(401);
    expect((await read(shop.admin, "?days=90")).body.sales!.trend).toHaveLength(90);
    for (const query of ["?days=31", "?days=abc", "?companyId=1"]) expect((await read(shop.admin, query)).status, query).toBe(400);
  });

  it("gives the warehouse its orders and stock, but nothing about money", async () => {
    const shop = await createShop();
    await orderIn(shop, "SUBMITTED", 1);
    await orderIn(shop, "APPROVED", 2);
    const { status, body } = await read(shop.staff);
    expect(status).toBe(200);
    expect(body).toMatchObject({ sales: null, orders: { value: null } });
    expect(body.orders.byStatus.map(({ status: name, count, valuePaise }) => [name, count, valuePaise])).toEqual([
      ["APPROVED", 1, null], ["PACKED", 0, null], ["DISPATCHED", 0, null], ["DELIVERED", 0, null], ["CANCELLED", 0, null],
    ]);
    expect(body.warehouses).toMatchObject([{ available: 98, reserved: 2 }]);
    await expect(getSales(shop.staff, 7)).rejects.toMatchObject({ code: "FORBIDDEN" });
    for (const user of [shop.admin, shop.sales]) expect((await read(user)).body.sales).toMatchObject({ orders: 1 });
  });

  it("never mixes companies, and works for a company without any records", async () => {
    const [ours, theirs] = [await createShop(), await createShop()];
    await orderIn(theirs, "DISPATCHED", 5);
    const empty = await createCompany(`empty-${Date.now()}`);
    for (const user of [ours.admin, empty.admin]) {
      const { orders, sales, runOut, lowStock } = await getDashboard(user, 30);
      expect(orders.value).toEqual({ salesPaise: 0, pendingPaise: 0 });
      expect(orders.byStatus.every(({ count }) => count === 0)).toBe(true);
      expect(sales).toMatchObject({ orders: 0, valuePaise: 0, topProducts: [] });
      expect([runOut, lowStock.products]).toEqual([[], []]);
    }
  });
});
