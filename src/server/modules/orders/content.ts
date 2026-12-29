import "server-only";
import { type ClientSession, Types } from "mongoose";
import { MAX_LINE_PAISE, MAX_QUANTITY, priceLine, sumLines } from "@/lib/pricing";
import { type Customer, CustomerModel } from "@/server/db/models/customer";
import type { Order, OrderCustomer, OrderItem } from "@/server/db/models/order";
import { ProductModel } from "@/server/db/models/product";
import { WarehouseModel } from "@/server/db/models/warehouse";
import { notFound } from "@/server/db/object-id";
import { scoped, type TenantContext } from "@/server/db/tenant-scope";
import { AppError } from "@/server/errors/app-error";
import { buildSearchKeys } from "../search";
import type { OrderContent } from "./schema";

/**
 * Turns what the user chose into what is stored. Ids are looked up inside the company, and
 * every price, tax rate and total comes from the database, never from the request.
 */
export async function buildContent(
  context: TenantContext,
  number: string,
  input: OrderContent,
  session: ClientSession,
) {
  const customer = await requireCustomer(context, new Types.ObjectId(input.customerId), session);
  const warehouseId = new Types.ObjectId(input.warehouseId);
  await requireWarehouse(context, warehouseId, session);

  // The same product twice becomes one line, so stock is later checked once per product.
  const quantities = new Map<string, number>();
  for (const { productId, quantity } of input.items) {
    const id = productId.toLowerCase();
    quantities.set(id, (quantities.get(id) ?? 0) + quantity);
  }
  const products = await findProducts(context, [...quantities.keys()].map((id) => new Types.ObjectId(id)), session);

  const items = [...quantities].map(([id, quantity]): OrderItem => {
    const product = products.get(id);
    if (!product) throw notFound("Product");
    if (product.status !== "ACTIVE") {
      throw new AppError("CONFLICT", `${product.name} is archived. Remove it from the order.`);
    }
    if (quantity > MAX_QUANTITY || product.pricePaise * quantity > MAX_LINE_PAISE) {
      throw new AppError("VALIDATION_FAILED", `The quantity of ${product.name} is too large.`);
    }
    const line = { unitPricePaise: product.pricePaise, taxRateBps: product.taxRateBps, quantity };
    return { productId: product._id, sku: product.sku, name: product.name, ...line, ...priceLine(line, input.discountBps) };
  });

  return {
    ...customerFields(number, customer),
    customerId: customer._id,
    warehouseId,
    discountBps: input.discountBps,
    notes: input.notes,
    items,
    ...sumLines(items),
  };
}

/** The copy of the customer kept on the order, and the words the order is found by. */
export function customerFields(
  number: string,
  { code, name, email, phone, billingAddress, shippingAddress }: Customer,
): { customer: OrderCustomer; searchKeys: string[] } {
  return {
    customer: { code, name, email, phone, billingAddress, shippingAddress },
    searchKeys: buildSearchKeys(number, name, code),
  };
}

/** Refuses a draft whose products are no longer sold as the draft says. */
export async function requireCurrentProducts(context: TenantContext, order: Order, session: ClientSession) {
  const products = await findProducts(context, order.items.map(({ productId }) => productId), session);
  const changed = order.items.filter((item) => {
    const product = products.get(item.productId.toString());
    return (
      product?.status !== "ACTIVE" ||
      product.pricePaise !== item.unitPricePaise ||
      product.taxRateBps !== item.taxRateBps ||
      product.name !== item.name ||
      product.sku !== item.sku
    );
  });
  if (changed.length === 0) return;
  throw new AppError(
    "CONFLICT",
    `Prices or details changed since this draft was saved: ${changed.map(({ name }) => name).join(", ")}. Edit the draft, check it and save it again.`,
  );
}

export async function requireCustomer(context: TenantContext, id: Types.ObjectId, session: ClientSession) {
  const customer = await CustomerModel.findOne(scoped(context, { _id: id }), null, { session }).lean();
  if (!customer) throw notFound("Customer");
  if (customer.status !== "ACTIVE") throw new AppError("CONFLICT", "This customer is archived. Restore it first.");
  return customer;
}

export async function requireWarehouse(context: TenantContext, id: Types.ObjectId, session: ClientSession) {
  const warehouse = await WarehouseModel.findOne(scoped(context, { _id: id }), "active", { session }).lean();
  if (!warehouse) throw notFound("Warehouse");
  if (!warehouse.active) throw new AppError("CONFLICT", "This warehouse is inactive. Choose another one.");
}

async function findProducts(context: TenantContext, ids: Types.ObjectId[], session: ClientSession) {
  const products = await ProductModel.find(
    scoped(context, { _id: { $in: ids } }),
    "sku name pricePaise taxRateBps status",
    { session },
  ).lean();
  return new Map(products.map((product) => [product._id.toString(), product]));
}
