import mongoose, { type Types } from "mongoose";
import { beforeAll, describe, expect, it } from "vitest";
import * as availability from "@/app/api/v1/inventory/availability/route";
import * as action from "@/app/api/v1/orders/[id]/[action]/route";
import * as order from "@/app/api/v1/orders/[id]/route";
import * as orders from "@/app/api/v1/orders/route";
import * as customer from "@/app/api/v1/customers/[id]/route";
import * as customers from "@/app/api/v1/customers/route";
import { ensureIndexes } from "@/server/db/ensure-indexes";
import { CustomerModel } from "@/server/db/models/customer";
import { type Order, OrderModel } from "@/server/db/models/order";
import { scoped } from "@/server/db/tenant-scope";
import { searchFilter, buildSearchKeys } from "@/server/modules/search";
import { PASSWORD } from "../support/companies";
import { newKey } from "../support/inventory";
import { act, addCustomer, ADDRESS, createShop, customerInput, type Shop, storedOrder } from "../support/orders";
import { actAs, signIn } from "../support/sign-in";
import { setupTestDatabase } from "../support/test-database";

setupTestDatabase();

type Handler = (request: Request, route: { params: Promise<never> }) => Promise<Response>;
type Call = { query?: string; params?: object; body?: unknown; key?: string };
const cookies = new Map<string, string | undefined>();
let ours: Shop;
let theirs: Shop;
let ourOrder: string;
let theirOrder: string;

beforeAll(async () => {
  await ensureIndexes();
  ours = await createShop("ours");
  theirs = await createShop("theirs");
  for (const shop of [ours, theirs]) {
    for (const user of [shop.admin, shop.sales, shop.staff]) {
      cookies.set(user.email, (await signIn(user.email, PASSWORD)).cookie);
    }
  }
  ourOrder = (await ours.order()).id;
  theirOrder = (await theirs.order()).id;
  await act(theirs.sales, theirOrder, "SUBMIT");
});

const as = (user?: { email: string }) => actAs(user && cookies.get(user.email));
async function call(handler: unknown, { query = "", params = {}, body, key = newKey() }: Call = {}) {
  const request = new Request(`http://localhost:3000/api/v1/x${query}`, {
    method: body === undefined ? "GET" : "POST",
    headers: key ? { "idempotency-key": key } : {},
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const response = await (handler as Handler)(request, { params: Promise.resolve(params as never) });
  return { status: response.status, body: await response.json() };
}

describe("roles", () => {
  const everything = (): [string, unknown, Call][] => [
    ["list customers", customers.GET, {}],
    ["view customer", customer.GET, { params: { id: ours.customer } }],
    ["create customer", customers.POST, { body: customerInput() }],
    ["edit customer", customer.PATCH, { params: { id: ours.customer }, body: { name: "Corner Store" } }],
    ["create order", orders.POST, { body: ours.content() }],
  ];

  it("answers 401 to everyone who is not signed in", async () => {
    as(undefined);
    const more: [string, unknown, Call][] = [
      ["list orders", orders.GET, {}],
      ["view order", order.GET, { params: { id: ourOrder } }],
      ["edit order", order.PATCH, { params: { id: ourOrder }, body: { ...ours.content(), version: 1 } }],
      ["submit", action.POST, { params: { id: ourOrder, action: "submit" }, body: { version: 1 } }],
      ["availability", availability.GET, { query: `?warehouse=${ours.warehouse}&products=${ours.product}` }],
    ];
    for (const [name, handler, options] of [...everything(), ...more]) {
      expect((await call(handler, options)).status, name).toBe(401);
    }
  });

  it("gives customers and new orders to admin and sales, not to the warehouse", async () => {
    for (const user of [ours.admin, ours.sales]) {
      as(user);
      for (const [name, handler, options] of everything()) expect((await call(handler, options)).status, name).toBeLessThan(300);
    }
    as(ours.staff);
    for (const [name, handler, options] of everything()) expect((await call(handler, options)).status, name).toBe(403);
  });

  it("shows the warehouse only approved orders", async () => {
    const { id } = await ours.order(ours.sales, { notes: "For the warehouse" });
    as(ours.staff);
    for (const step of ["SUBMIT", "APPROVE"] as const) {
      expect((await call(order.GET, { params: { id } })).status).toBe(404);
      expect((await call(orders.GET)).body.total).toBe(0);
      expect((await call(orders.GET, { query: "?status=SUBMITTED" })).body.total).toBe(0);
      expect((await call(orders.GET, { query: "?status=DRAFT" })).body.total).toBe(0);
      await act(ours.admin, id, step);
    }
    const { status, body } = await call(order.GET, { params: { id } });
    expect(status).toBe(200);
    expect(body.order).toMatchObject({ customer: { name: "Corner Store", shippingAddress: ADDRESS }, actions: ["REPORT", "PACK"], canEdit: false });
    const listed = async () => (await call(orders.GET)).body.orders.map((row: { id: string }) => row.id);
    expect(await listed()).toEqual([id]);

    // The goods may be in a box already, so a cancelled order does not vanish from their list.
    await act(ours.admin, id, "CANCEL");
    expect((await call(order.GET, { params: { id } })).body.order).toMatchObject({ status: "CANCELLED", actions: [] });
    expect(await listed()).toEqual([id]);
    // One that was cancelled before approval never concerned them.
    const early = await ours.order();
    await act(ours.admin, early.id, "CANCEL");
    expect((await call(order.GET, { params: { id: early.id } })).status).toBe(404);
    expect(await listed()).toEqual([id]);
  });
});

describe("what orders are worth", () => {
  it("never reaches the warehouse, not even through sorting or filtering", async () => {
    const { id } = await ours.order(ours.sales);
    await act(ours.sales, id, "SUBMIT");
    await act(ours.admin, id, "APPROVE");
    const MONEY = /"(?:unitPricePaise|totalPaise|subtotalPaise|taxPaise|discountPaise|grossPaise)":\d/;

    as(ours.staff);
    const seen = [await call(orders.GET), await call(order.GET, { params: { id } })];
    for (const { status, body } of seen) {
      expect(status).toBe(200);
      expect(JSON.stringify(body)).not.toMatch(MONEY);
    }
    expect(seen[1]!.body.order).toMatchObject({ amounts: null, items: [{ quantity: 2, price: null }] });
    for (const query of ["?min=1", "?max=0", "?sort=total"]) {
      expect((await call(orders.GET, { query })).status, query).toBe(403);
    }

    as(ours.sales);
    expect((await call(order.GET, { params: { id } })).body.order).toMatchObject({
      amounts: { totalPaise: 23_600 }, items: [{ price: { unitPricePaise: 10_000, totalPaise: 23_600 } }],
    });
    await act(ours.admin, id, "CANCEL");
  });
});

describe("company separation", () => {
  it("answers 404 for another company's customer, order, product or warehouse", async () => {
    const before = await storedOrder(theirs.admin, theirOrder);
    as(ours.admin);
    const { version } = before;
    const attempts: [string, unknown, Call][] = [
      ["view customer", customer.GET, { params: { id: theirs.customer } }],
      ["edit customer", customer.PATCH, { params: { id: theirs.customer }, body: { name: "Taken" } }],
      ["view order", order.GET, { params: { id: theirOrder } }],
      ["edit order", order.PATCH, { params: { id: theirOrder }, body: { ...ours.content(), version } }],
      ...["withdraw", "approve"].map((name): [string, unknown, Call] => [
        name, action.POST, { params: { id: theirOrder, action: name }, body: { version } },
      ]),
      ["pack", action.POST, { params: { id: theirOrder, action: "pack" }, body: { version, items: [{ productId: theirs.product, quantity: 2 }] } }],
      ["dispatch", action.POST, { params: { id: theirOrder, action: "dispatch" }, body: { version, carrier: "Own vehicle" } }],
      ["deliver", action.POST, { params: { id: theirOrder, action: "deliver" }, body: { version } }],
      ["report", action.POST, { params: { id: theirOrder, action: "report" }, body: { version, reason: "Not mine", unusable: [{ productId: theirs.product, quantity: 1 }] } }],
      ...["cancel", "reject"].map((name): [string, unknown, Call] => [
        name, action.POST, { params: { id: theirOrder, action: name }, body: { version, reason: "Not mine" } },
      ]),
      ["their customer", orders.POST, { body: ours.content({ customerId: theirs.customer }) }],
      ["their warehouse", orders.POST, { body: ours.content({ warehouseId: theirs.warehouse }) }],
      ["their product", orders.POST, { body: ours.content({ items: [{ productId: theirs.product, quantity: 1 }] }) }],
      ["their product in an edit", order.PATCH, {
        params: { id: ourOrder }, body: { ...ours.content({ items: [{ productId: theirs.product, quantity: 1 }] }), version: 1 },
      }],
      ["availability", availability.GET, { query: `?warehouse=${theirs.warehouse}&products=${theirs.product}` }],
    ];
    for (const [name, handler, options] of attempts) expect((await call(handler, options)).status, name).toBe(404);
    expect(await storedOrder(theirs.admin, theirOrder)).toEqual(before);
    expect((await CustomerModel.findOne(scoped(theirs.admin)).lean())?.name).toBe("Corner Store");
    expect((await storedOrder(ours.admin, ourOrder)).version).toBe(1);
  });

  it("never lists another company's records", async () => {
    as(ours.sales);
    for (const handler of [customers.GET, orders.GET]) {
      const text = JSON.stringify((await call(handler)).body);
      for (const id of [theirs.customer, theirOrder, theirs.id.toString()]) expect(text).not.toContain(id);
    }
    for (const query of [`?customer=${theirs.customer}`, `?warehouse=${theirs.warehouse}`]) {
      expect((await call(orders.GET, { query })).body.total).toBe(0);
    }
    const { body } = await call(availability.GET, { query: `?warehouse=${ours.warehouse}&products=${theirs.product},${ours.product}` });
    expect(body.available).toEqual({ [theirs.product]: 0, [ours.product]: 100 });
  });
});

describe("validation", () => {
  it("refuses prices, totals, status, number and companyId from the browser", async () => {
    as(ours.admin);
    const count = await OrderModel.countDocuments(scoped(ours.admin));
    const item = { productId: ours.product, quantity: 1 };
    const wrong: Record<string, unknown>[] = [
      { companyId: theirs.id.toString() }, { totalPaise: 1 }, { taxPaise: 0 }, { status: "APPROVED" }, { number: "SO-1" },
      { createdBy: ours.admin.userId.toString() }, { timeline: [] }, { discountBps: 5001 }, { discountBps: -1 }, { discountBps: 1.5 },
      { items: [] }, { items: [{ ...item, unitPricePaise: 1 }] }, { items: [{ ...item, taxRateBps: 0 }] },
      { items: [{ ...item, quantity: 0 }] }, { items: [{ ...item, quantity: 1.5 }] }, { items: Array(51).fill(item) },
      { customerId: { $ne: null } }, { notes: "x".repeat(1001) },
    ];
    for (const change of wrong) {
      const name = Object.keys(change).join();
      expect((await call(orders.POST, { body: ours.content(change) })).status, name).toBe(400);
      expect((await call(order.PATCH, { params: { id: ourOrder }, body: { ...ours.content(change), version: 1 } })).status, name).toBe(400);
    }
    expect((await call(orders.POST, { body: ours.content(), key: "" })).status).toBe(400);
    expect(await OrderModel.countDocuments(scoped(ours.admin))).toBe(count);
  });

  it("asks for a reason exactly where one belongs, and knows no other action", async () => {
    as(ours.admin);
    const { id } = await ours.order();
    const send = (name: string, body: object) => call(action.POST, { params: { id, action: name }, body: { version: 1, ...body } });
    expect((await send("cancel", {})).body.error.details.fields).toEqual([{ path: "reason", message: "Say why." }]);
    expect((await send("submit", { reason: "Because" })).status).toBe(400);
    expect((await send("submit", { status: "APPROVED" })).status).toBe(400);
    for (const name of ["reserve", "delete", "__proto__"]) expect((await send(name, {})).status, name).toBe(404);
    expect((await send("submit", {})).status).toBe(200);
    expect(Object.keys(order)).toEqual(expect.arrayContaining(["GET", "PATCH"]));
    expect(order).not.toHaveProperty("DELETE");
  });

  it("checks customer details and stores phone numbers one way", async () => {
    as(ours.sales);
    const { status, body } = await call(customers.POST, {
      body: customerInput({ code: "a b", email: "no", phone: "123", billingAddress: { ...ADDRESS, pincode: "0123" } }),
    });
    expect(status).toBe(400);
    expect(body.error.details.fields.map(({ path }: { path: string }) => path).sort()).toEqual([
      "billingAddress.pincode", "code", "email", "phone",
    ]);
    expect((await call(customers.POST, { body: customerInput({ companyId: theirs.id.toString() }) })).status).toBe(400);
    for (const phone of ["0000000002", "000000 00002", "+91-00000-00002"]) {
      const created = await call(customers.POST, { body: customerInput({ phone }) });
      const { body: found } = await call(customer.GET, { params: { id: created.body.id } });
      expect(found.customer.phone).toBe("+910000000002");
    }
  });
});

describe("customers", () => {
  it("have unique codes per company, and are found by name, code, phone and city", async () => {
    const id = await addCustomer(ours.sales, {
      code: "zen-1", name: "Zenith Mart", phone: "0000077777", shippingAddress: { ...ADDRESS, city: "Kochi" },
    });
    await expect(addCustomer(ours.sales, { code: "ZEN-1" })).rejects.toMatchObject({ code: "CONFLICT" });
    await addCustomer(theirs.sales, { code: "ZEN-1" });
    as(ours.sales);
    const find = async (query: string) => (await call(customers.GET, { query })).body.customers.map((row: { id: string }) => row.id);
    for (const q of ["zenith", "ZEN-1", "0000077777", "kochi", "mart%20zen"]) expect(await find(`?q=${q}`), q).toEqual([id]);

    await call(customer.PATCH, { params: { id }, body: { name: "Apex Mart", status: "ARCHIVED" } });
    expect(await find("?q=zenith&status=ALL")).toEqual([]);
    expect(await find("?q=apex")).toEqual([]);
    expect(await find("?q=apex&status=ARCHIVED")).toEqual([id]);
    await call(customer.PATCH, { params: { id }, body: { status: "ACTIVE" } });
    expect(await find("?q=apex")).toEqual([id]);
  });
});

describe("the order list", () => {
  it("searches, filters and sorts, and reads one page of 2,000 orders through an index", async () => {
    const shop = await createShop("large");
    const { id } = await shop.order();
    const template: Partial<Order & { _id: Types.ObjectId }> = await storedOrder(shop.admin, id);
    delete template._id;
    const statuses = ["DRAFT", "SUBMITTED", "REJECTED", "CANCELLED"] as const;
    await OrderModel.insertMany(
      Array.from({ length: 2000 }, (_, index) => {
        const number = `SO-${String(index + 2).padStart(6, "0")}`;
        const name = index % 100 ? "Plain Shop" : "Rare Shop";
        return {
          ...template, number, status: statuses[index % 4], totalPaise: (index % 7) * 1000, createdAt: new Date(index * 1000),
          customer: { ...template.customer, name }, searchKeys: buildSearchKeys(number, name),
        };
      }),
    );
    cookies.set(shop.sales.email, (await signIn(shop.sales.email, PASSWORD)).cookie);
    as(shop.sales);
    const list = async (query: string) => (await call(orders.GET, { query })).body;
    expect(await list("?q=rare")).toMatchObject({ total: 20 });
    expect((await list("?q=so-001234")).orders).toMatchObject([{ number: "SO-001234" }]);
    expect(await list("?status=SUBMITTED")).toMatchObject({ total: 500, pageCount: 20 });
    const totals = (await list("?sort=total&dir=desc")).orders.map(({ totalPaise }: { totalPaise: number }) => totalPaise);
    expect(totals).toEqual([...totals].sort((a, b) => b - a));
    const [one, two] = [await list("?sort=total"), await list("?sort=total&page=2")];
    expect(new Set([...one.orders, ...two.orders].map((row: { id: string }) => row.id)).size).toBe(50);

    // Totals run from ₹0 to ₹60 in steps of ₹10. Both ends count.
    expect((await list("?min=30&max=40")).orders.every((row: { totalPaise: number }) => [3000, 4000].includes(row.totalPaise))).toBe(true);
    expect((await list("?min=30&max=40")).total).toBe(await OrderModel.countDocuments(scoped(shop.admin, { totalPaise: { $in: [3000, 4000] } })));
    expect((await list("?status=SUBMITTED&min=60")).total).toBe(
      await OrderModel.countDocuments(scoped(shop.admin, { status: "SUBMITTED" as const, totalPaise: { $gte: 6000 } })),
    );
    expect(await list("?min=300")).toMatchObject({ total: 0 });
    for (const query of ["?min=-1", "?max=1.5", "?min=abc", "?min[$gt]=1"]) {
      expect((await call(orders.GET, { query })).status, query).toBe(400);
    }

    const examined = async (query: { explain: (level: "executionStats") => unknown }) =>
      ((await query.explain("executionStats")) as { executionStats: { totalDocsExamined: number } }).executionStats.totalDocsExamined;
    const newest = { createdAt: -1, _id: -1 } as const;
    const mine = scoped(shop.admin);
    expect(await examined(OrderModel.find(mine).sort(newest).limit(25).lean())).toBe(25);
    expect(await examined(OrderModel.find({ ...mine, status: "SUBMITTED" }).sort(newest).limit(25).lean())).toBe(25);
    expect(await examined(OrderModel.find({ ...mine, status: "SUBMITTED" }).sort({ totalPaise: -1, _id: -1 }).limit(25).lean())).toBe(25);
    expect(await examined(OrderModel.find({ ...mine, ...searchFilter("rare") }).lean())).toBe(20);
    expect(await examined(OrderModel.find({ ...mine, totalPaise: { $gte: 6000 } }).sort({ totalPaise: -1, _id: -1 }).limit(25).lean())).toBe(25);
  });

  it("creates the documented indexes", async () => {
    const keys = async (name: string) =>
      (await mongoose.connection.collection(name).indexes()).slice(1).map(({ key, unique }) => Object.keys(key).join() + (unique ? " unique" : ""));
    expect(await keys("customers")).toEqual(["companyId,code unique", "companyId,status,name,_id", "companyId,searchKeys"]);
    expect(await keys("orders")).toEqual([
      "companyId,number unique", "companyId,createdAt,_id", "companyId,status,createdAt,_id",
      "companyId,status,totalPaise,_id", "companyId,totalPaise,_id", "companyId,customerId,createdAt,_id", "companyId,searchKeys",
    ]);
  });
});
