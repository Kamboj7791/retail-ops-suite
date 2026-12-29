import type { RequestContext } from "@/server/auth/context";
import type { OrderAction } from "@/lib/orders";
import { OrderModel } from "@/server/db/models/order";
import { scoped } from "@/server/db/tenant-scope";
import { createCustomerSchema } from "@/server/modules/customers/schema";
import { createCustomer } from "@/server/modules/customers/service";
import { changeStatus } from "@/server/modules/orders/change-status";
import { createOrder } from "@/server/modules/orders/drafts";
import { orderContentSchema } from "@/server/modules/orders/schema";
import { createCompany } from "./companies";
import { addProduct, addWarehouse, adjust, newKey } from "./inventory";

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

const NEEDS_REASON: OrderAction[] = ["CANCEL", "REJECT"];

/** Performs an action on the order as it is now, unless told which version to use. */
export async function act(user: RequestContext, id: string, action: OrderAction, version?: number, key = newKey()) {
  const current = version ?? (await storedOrder(user, id)).version;
  const reason = NEEDS_REASON.includes(action) ? "Test reason" : undefined;
  return changeStatus(user, id, action, key, { version: current, reason });
}
