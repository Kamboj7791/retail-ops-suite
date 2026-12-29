import { expect } from "vitest";
import type { RequestContext } from "@/server/auth/context";
import type { OrderAction } from "@/lib/orders";
import { OrderModel } from "@/server/db/models/order";
import { scoped } from "@/server/db/tenant-scope";
import { createCustomerSchema } from "@/server/modules/customers/schema";
import { createCustomer } from "@/server/modules/customers/service";
import { changeStatus } from "@/server/modules/orders/change-status";
import { createOrder } from "@/server/modules/orders/drafts";
import { type ActionInput, orderContentSchema } from "@/server/modules/orders/schema";
import { createCompany } from "./companies";
import { addProduct, addWarehouse, adjust, inventoryOf, movementsOf, newKey } from "./inventory";

export const ADDRESS = { line1: "12 Example Street", line2: "", city: "Pune", state: "Maharashtra", pincode: "411001" };

let counter = 0;
export const customerInput = (fields: Record<string, unknown> = {}) => ({
  code: `CU-${(counter += 1)}`,
  name: "Corner Store",
  email: "shop@store.example",
  phone: "+91 00000 00001",
  billingAddress: ADDRESS,
  shippingAddress: ADDRESS,
  ...fields,
});

export const addCustomer = async (user: RequestContext, fields: Record<string, unknown> = {}) =>
  (await createCustomer(user, createCustomerSchema.parse(customerInput(fields)))).id;

/** A company that can take orders: one customer, one warehouse, one product with 100 units. */
export async function createShop(slug = `s-${crypto.randomUUID().slice(0, 8)}`) {
  const company = await createCompany(slug);
  const customer = await addCustomer(company.admin);
  const warehouse = await addWarehouse(company.admin);
  const product = await addProduct(company.admin, { name: "Jar", pricePaise: 10_000, taxRateBps: 1800 });
  await adjust(company.admin, product, warehouse, { quantity: 100 });
  const content = (changes: Record<string, unknown> = {}) => ({
    customerId: customer,
    warehouseId: warehouse,
    items: [{ productId: product, quantity: 2 }],
    ...changes,
  });
  const order = (user: RequestContext = company.sales, changes: Record<string, unknown> = {}, key = newKey()) =>
    createOrder(user, key, orderContentSchema.parse(content(changes)));
  return { ...company, staff: company.warehouse, customer, warehouse, product, content, order };
}
export type Shop = Awaited<ReturnType<typeof createShop>>;

export const storedOrder = (user: RequestContext, id: string) =>
  OrderModel.findOne(scoped(user, { _id: id })).orFail().lean();

const NEEDS_REASON: OrderAction[] = ["CANCEL", "REJECT", "REPORT"];

/** Performs an action on the order as it is now, with sensible input, unless told otherwise. */
export async function act(
  user: RequestContext,
  id: string,
  action: OrderAction,
  version?: number,
  key = newKey(),
  input: Partial<ActionInput> = {},
) {
  const order = await storedOrder(user, id);
  const all = order.items.map(({ productId, quantity }) => ({ productId: productId.toString(), quantity }));
  return changeStatus(user, id, action, key, {
    version: version ?? order.version,
    ...(NEEDS_REASON.includes(action) && { reason: "Test reason" }),
    ...(action === "REPORT" && { unusable: [{ ...all[0]!, quantity: 1 }] }),
    ...(action === "PACK" && { items: all }),
    ...(action === "DISPATCH" && { carrier: "Own vehicle" }),
    // A cancellation has to answer a report.
    ...(action === "CANCEL" && order.problemItems && { unusable: [] }),
    ...input,
  });
}

export const actWith = (user: RequestContext, id: string, action: OrderAction, input: Partial<ActionInput>) =>
  act(user, id, action, undefined, undefined, input);

export async function advance(user: RequestContext, id: string, ...actions: OrderAction[]) {
  for (const action of actions) await act(user, id, action);
}

/**
 * The rule everything else serves: reserved stock is exactly what approved and packed orders
 * hold, no quantity is negative, and the history leads to the present stock without a gap.
 */
export async function expectStockToAddUp(user: RequestContext) {
  const [inventory, movements] = [await inventoryOf(user), await movementsOf(user)];
  const orders = await OrderModel.find(scoped(user, { status: { $in: ["APPROVED" as const, "PACKED" as const] } })).lean();
  const withStock = new Set(movements.filter(({ type }) => type === "RESERVE").map(({ orderId }) => String(orderId)));
  const place = (warehouseId: unknown, productId: unknown) => `${warehouseId}/${productId}`;

  const held = new Map<string, number>();
  for (const order of orders.filter(({ _id }) => withStock.has(String(_id)))) {
    for (const { productId, quantity } of order.items) {
      const key = place(order.warehouseId, productId);
      held.set(key, (held.get(key) ?? 0) + quantity);
    }
  }
  const sums = new Map<string, { available: number; reserved: number }>();
  for (const { warehouseId, productId, quantityChange, reservedChange = 0 } of movements) {
    const key = place(warehouseId, productId);
    const sum = sums.get(key) ?? { available: 0, reserved: 0 };
    sums.set(key, { available: sum.available + quantityChange, reserved: sum.reserved + reservedChange });
  }
  for (const { warehouseId, productId, available, reserved } of inventory) {
    const key = place(warehouseId, productId);
    expect({ available, reserved }).toEqual(sums.get(key));
    expect(reserved).toBe(held.get(key) ?? 0);
    expect(Math.min(available, reserved)).toBeGreaterThanOrEqual(0);
  }
  expect(sums.size).toBe(inventory.length);
}
