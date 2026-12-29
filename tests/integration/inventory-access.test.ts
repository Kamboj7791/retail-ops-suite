import { beforeAll, describe, expect, it } from "vitest";
import * as overview from "@/app/api/v1/inventory/overview/route";
import * as product from "@/app/api/v1/products/[id]/route";
import * as products from "@/app/api/v1/products/route";
import * as adjustments from "@/app/api/v1/stock-adjustments/route";
import * as movements from "@/app/api/v1/stock-movements/route";
import * as warehouse from "@/app/api/v1/warehouses/[id]/route";
import * as warehouses from "@/app/api/v1/warehouses/route";
import { ensureIndexes } from "@/server/db/ensure-indexes";
import { ProductModel } from "@/server/db/models/product";
import { WarehouseModel } from "@/server/db/models/warehouse";
import { scoped } from "@/server/db/tenant-scope";
import { createCompany, PASSWORD } from "../support/companies";
import { addProduct, addWarehouse, adjust, inventoryOf, movementsOf, newKey } from "../support/inventory";
import { actAs, signIn } from "../support/sign-in";
import { setupTestDatabase } from "../support/test-database";

setupTestDatabase();

type Company = Awaited<ReturnType<typeof createCompany>>;
type Handler = (request: Request, route: { params: Promise<never> }) => Promise<Response>;
type Call = { query?: string; id?: string; body?: unknown; key?: string };

const cookies = new Map<string, string | undefined>();
const own = { product: "", warehouse: "" };
const foreign = { product: "", warehouse: "" };
let ours: Company;
let theirs: Company;

beforeAll(async () => {
  await ensureIndexes();
  ours = await createCompany("ours");
  theirs = await createCompany("theirs");
  for (const [company, ids] of [[ours, own], [theirs, foreign]] as const) {
    ids.product = await addProduct(company.admin, { name: `Jar of ${company.admin.name}`, sku: "SAME-SKU" });
    ids.warehouse = await addWarehouse(company.admin, "SAME-CODE");
    await adjust(company.admin, ids.product, ids.warehouse, { quantity: 100 });
    for (const user of [company.admin, company.sales, company.warehouse]) {
      cookies.set(user.email, (await signIn(user.email, PASSWORD)).cookie);
    }
  }
});

const as = (user?: { email: string }) => actAs(user && cookies.get(user.email));

async function call(handler: unknown, { query = "", id = "", body, key }: Call = {}) {
  const request = new Request(`http://localhost:3000/api/v1/x${query}`, {
    method: body === undefined ? "GET" : "POST",
    headers: key ? { "idempotency-key": key } : {},
    ...(body !== undefined && { body: JSON.stringify(body) }),
  });
  const response = await (handler as Handler)(request, { params: Promise.resolve({ id } as never) });
  return { status: response.status, body: await response.json() };
}

const newProduct = (sku: string) => ({ sku, name: "Jug", category: "Jugs", pricePaise: 100, reorderLevel: 1 });
const newWarehouse = (code: string) => ({ code, name: "Depot", city: "Pune", address: "1 Example Road" });
const delivery = (ids = own) => ({
  productId: ids.product, warehouseId: ids.warehouse, type: "RECEIPT", quantity: 1, reason: "Delivery",
});

const reads = (): [string, unknown, Call][] => [
  ["list products", products.GET, {}],
  ["view a product", product.GET, { id: own.product }],
  ["list warehouses", warehouses.GET, {}],
  ["view history", movements.GET, {}],
  ["view the overview", overview.GET, {}],
];
const catalogueWrites = (suffix: string): [string, unknown, Call][] => [
  ["create a product", products.POST, { body: newProduct(`P-${suffix}`) }],
  ["edit a product", product.PATCH, { id: own.product, body: { name: "Renamed" } }],
  ["archive a product", product.PATCH, { id: own.product, body: { status: "ACTIVE" } }],
  ["create a warehouse", warehouses.POST, { body: newWarehouse(`W-${suffix}`) }],
  ["edit a warehouse", warehouse.PATCH, { id: own.warehouse, body: { name: "Renamed" } }],
];
const adjustment = (): [string, unknown, Call] => ["adjust stock", adjustments.POST, { body: delivery(), key: newKey() }];

describe("roles", () => {
  it("answers 401 to everyone who is not signed in", async () => {
    as(undefined);
    for (const [name, handler, options] of [...reads(), ...catalogueWrites("ANON"), adjustment()]) {
      expect((await call(handler, options)).status, name).toBe(401);
    }
  });

  it("lets every role read", async () => {
    for (const user of [ours.admin, ours.sales, ours.warehouse]) {
      as(user);
      for (const [name, handler, options] of reads()) expect((await call(handler, options)).status, name).toBe(200);
    }
  });

  it("lets only admins manage products and warehouses", async () => {
    for (const user of [ours.sales, ours.warehouse]) {
      as(user);
      for (const [name, handler, options] of catalogueWrites(user.role)) {
        expect((await call(handler, options)).status, `${user.role}: ${name}`).toBe(403);
      }
    }
    as(ours.admin);
    for (const [name, handler, options] of catalogueWrites("ADMIN")) {
      expect((await call(handler, options)).status, name).toBeLessThan(300);
    }
  });

  it("lets admins and warehouse staff adjust stock, and sales only look", async () => {
    const before = (await movementsOf(ours.admin)).length;
    for (const [user, status] of [[ours.sales, 403], [ours.warehouse, 200], [ours.admin, 200]] as const) {
      as(user);
      const [, handler, options] = adjustment();
      expect((await call(handler, options)).status, user.role).toBe(status);
    }
    expect(await movementsOf(ours.admin)).toHaveLength(before + 2);
  });
});

describe("company separation", () => {
  it("answers 404 for another company's records and leaves them untouched", async () => {
    as(ours.admin);
    const before = [await inventoryOf(theirs.admin), await movementsOf(theirs.admin)];
    const mixed = [
      { product: foreign.product, warehouse: own.warehouse },
      { product: own.product, warehouse: foreign.warehouse },
      foreign,
    ];
    const attempts: [string, unknown, Call][] = [
      ["view product", product.GET, { id: foreign.product }],
      ["edit product", product.PATCH, { id: foreign.product, body: { name: "Taken" } }],
      ["edit warehouse", warehouse.PATCH, { id: foreign.warehouse, body: { name: "Taken" } }],
      ["filter by warehouse", products.GET, { query: `?warehouse=${foreign.warehouse}` }],
      ...mixed.map((ids): [string, unknown, Call] => ["adjust", adjustments.POST, { body: delivery(ids), key: newKey() }]),
    ];
    for (const [name, handler, options] of attempts) expect((await call(handler, options)).status, name).toBe(404);

    expect([await inventoryOf(theirs.admin), await movementsOf(theirs.admin)]).toEqual(before);
    expect((await ProductModel.findOne(scoped(theirs.admin)).lean())?.name).toBe("Jar of ADMIN theirs");
    expect((await WarehouseModel.findOne(scoped(theirs.admin)).lean())?.name).toBe("Test Depot");
  });

  it("never lists another company's records", async () => {
    as(theirs.sales);
    for (const [name, handler, options] of reads().filter(([label]) => label !== "view a product")) {
      const text = JSON.stringify((await call(handler, options)).body);
      expect(text, name).not.toContain(own.product);
      expect(text, name).not.toContain(own.warehouse);
      expect(text, name).not.toContain(ours.id.toString());
    }
    expect((await call(products.GET)).body).toMatchObject({ total: 1, products: [{ id: foreign.product, available: 100 }] });
    expect((await call(overview.GET)).body.totals).toMatchObject({ products: 1, warehouses: 1, available: 100 });
    // Asking for another company's history by id finds nothing.
    for (const query of [`?product=${own.product}`, `?warehouse=${own.warehouse}`]) {
      expect((await call(movements.GET, { query })).body.movements).toEqual([]);
    }
  });

  it("refuses a companyId anywhere in a request", async () => {
    as(ours.admin);
    const companyId = theirs.id.toString();
    const attempts: [unknown, Call][] = [
      [products.POST, { body: { ...newProduct("INJECTED"), companyId } }],
      [product.PATCH, { id: own.product, body: { name: "x", companyId } }],
      [warehouses.POST, { body: { ...newWarehouse("INJECTED"), companyId } }],
      [warehouse.PATCH, { id: own.warehouse, body: { name: "x", companyId } }],
      [adjustments.POST, { body: { ...delivery(), companyId }, key: newKey() }],
      [products.GET, { query: `?companyId=${companyId}` }],
      [movements.GET, { query: `?companyId=${companyId}` }],
    ];
    for (const [handler, options] of attempts) expect((await call(handler, options)).status).toBe(400);
  });
});

describe("validation", () => {
  it("names the wrong product fields", async () => {
    as(ours.admin);
    const { status, body } = await call(products.POST, {
      body: { sku: "a b", name: " ", category: "x", pricePaise: 10.5, reorderLevel: -1 },
    });
    expect(status).toBe(400);
    expect(body.error.details.fields.map(({ path }: { path: string }) => path).sort()).toEqual([
      "name", "pricePaise", "reorderLevel", "sku",
    ]);
  });

  it("rejects malformed adjustments", async () => {
    as(ours.warehouse);
    const before = await inventoryOf(ours.admin);
    const wrong = [
      { quantity: 0 }, { quantity: -5 }, { quantity: 1.5 }, { quantity: "5" }, { quantity: 1e9 }, { type: "SALE" },
      { reason: "  " }, { productId: { $ne: null } }, { newQuantity: 5 }, { userId: ours.admin.userId.toString() },
    ];
    for (const change of wrong) {
      const { status } = await call(adjustments.POST, { body: { ...delivery(), ...change }, key: newKey() });
      expect(status, JSON.stringify(change)).toBe(400);
    }
    for (const key of [undefined, "short", "k".repeat(65)]) {
      expect((await call(adjustments.POST, { body: delivery(), key })).status, key).toBe(400);
    }
    expect(await inventoryOf(ours.admin)).toEqual(before);
  });

  it("rejects malformed queries", async () => {
    as(ours.sales);
    for (const query of ["?sort=cost", "?page=0", "?page=x", "?warehouse=1", "?stock=high", "?status=DELETED"]) {
      expect((await call(products.GET, { query })).status, query).toBe(400);
    }
    expect((await call(movements.GET, { query: "?after=now" })).status).toBe(400);
  });

  it("offers no way to change or delete history", () => {
    expect(Object.keys(movements)).toEqual(["GET"]);
    expect(Object.keys(adjustments)).toEqual(["POST"]);
  });
});
