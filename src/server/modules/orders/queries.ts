import "server-only";
import { Types } from "mongoose";
import { PAGE_SIZE, SYSTEM_NAME } from "@/lib/inventory";
import type { OrderAction, OrderStatus, ProductQuantity } from "@/lib/orders";
import type { OrderTotals } from "@/lib/pricing";
import type { RequestContext } from "@/server/auth/context";
import { authorize, can } from "@/server/auth/permissions";
import { type Order, type OrderCustomer, OrderModel, type Shipment } from "@/server/db/models/order";
import { ProductModel } from "@/server/db/models/product";
import { UserModel } from "@/server/db/models/user";
import { WarehouseModel } from "@/server/db/models/warehouse";
import { notFound, parseId } from "@/server/db/object-id";
import { scoped } from "@/server/db/tenant-scope";
import { searchFilter } from "../search";
import { availableActions, HOLDS_STOCK, mayWrite, visibleOrders } from "./rules";
import type { ListOrdersQuery } from "./schema";
import { availableIn, hasReservation } from "./stock";

export type OrderSummary = {
  id: string;
  number: string;
  status: OrderStatus;
  customerName: string;
  itemCount: number;
  /** Null for roles that may not see what orders are worth. */
  totalPaise: number | null;
  createdAt: string;
  /** Damaged or missing units were reported, and nobody has dealt with it yet. */
  hasProblem: boolean;
};

export type OrderPage = { orders: OrderSummary[]; total: number; page: number; pageCount: number };

const SORT_FIELDS = { date: "createdAt", total: "totalPaise" } as const;

export async function listOrders(context: RequestContext, query: ListOrdersQuery): Promise<OrderPage> {
  authorize(context, "orders:read-approved");
  const seesMoney = can(context.role, "metrics:revenue");
  const { min, max } = query;
  const byValue = min !== undefined || max !== undefined;
  // Sorting or filtering by value would reveal it step by step.
  if (byValue || query.sort === "total") authorize(context, "metrics:revenue");
  const filter = scoped(context, {
    ...(byValue && {
      totalPaise: { ...(min !== undefined && { $gte: min * 100 }), ...(max !== undefined && { $lte: max * 100 }) },
    }),
    ...(query.customer && { customerId: parseId(query.customer, "Customer") }),
    ...(query.warehouse && { warehouseId: parseId(query.warehouse, "Warehouse") }),
    ...searchFilter(query.q),
    ...visibleOrders(context),
    ...(query.status && { status: query.status }),
  });
  const direction = query.dir === "asc" ? 1 : -1;
  const [rows, total] = await Promise.all([
    OrderModel.find(filter, "number status customer.name items.quantity totalPaise createdAt problemItems")
      .sort({ [SORT_FIELDS[query.sort]]: direction, _id: direction })
      .skip((query.page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE)
      .lean(),
    OrderModel.countDocuments(filter),
  ]);

  return {
    orders: rows.map((row) => ({
      id: row._id.toString(),
      number: row.number,
      status: row.status,
      customerName: row.customer.name,
      itemCount: row.items.length,
      totalPaise: seesMoney ? row.totalPaise : null,
      createdAt: row.createdAt.toISOString(),
      hasProblem: hasProblem(row),
    })),
    total,
    page: query.page,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
  };
}

/** Packing the order after all settles the report. */
const hasProblem = ({ status, problemItems }: Pick<Order, "status" | "problemItems">) =>
  status === "APPROVED" && problemItems !== undefined;

type DetailItem = Pick<Order["items"][number], "sku" | "name" | "quantity" | "taxRateBps"> & {
  productId: string;
  available: number;
  /** Null for roles that may not see what orders are worth, like `amounts` below. */
  price: { unitPricePaise: number; totalPaise: number } | null;
};

export type OrderDetail = {
  id: string;
  number: string;
  status: OrderStatus;
  version: number;
  customerId: string;
  customer: OrderCustomer;
  warehouse: { id: string; code: string; name: string };
  amounts: (OrderTotals & { discountBps: number }) | null;
  notes: string;
  items: DetailItem[];
  timeline: {
    action: Order["timeline"][number]["action"];
    from: OrderStatus | null;
    to: OrderStatus;
    user: string;
    /** Set when the system reserved stock later: who had approved the order. */
    approvedBy: string | null;
    at: string;
    reason: string;
  }[];
  /** Whether stock is reserved for this order right now. */
  holdsStock: boolean;
  problem: ProductQuantity[] | null;
  shipment: Shipment | null;
  createdBy: string;
  createdAt: string;
  canEdit: boolean;
  actions: OrderAction[];
};

export async function getOrder(context: RequestContext, id: string): Promise<OrderDetail> {
  const order = await findVisible(context, id);
  const userIds = [order.createdBy, ...order.timeline.flatMap(({ userId, approvedBy }) => userId ?? approvedBy ?? [])];
  const [users, warehouse, stock, holdsStock] = await Promise.all([
    UserModel.find(scoped(context, { _id: { $in: userIds } }), "name").lean(),
    WarehouseModel.findOne(scoped(context, { _id: order.warehouseId }), "code name").lean(),
    availableIn(context, order.warehouseId, order.items.map(({ productId }) => productId)),
    HOLDS_STOCK.includes(order.status) && hasReservation(context, order._id),
  ]);
  const seesMoney = can(context.role, "metrics:revenue");
  const { subtotalPaise, discountPaise, taxPaise, totalPaise, discountBps } = order;
  const nameOf = (userId: Types.ObjectId | null) =>
    userId === null ? SYSTEM_NAME : users.find(({ _id }) => _id.equals(userId))?.name ?? "Former user";

  return {
    id: order._id.toString(),
    number: order.number,
    status: order.status,
    version: order.version,
    customerId: order.customerId.toString(),
    customer: order.customer,
    warehouse: { id: order.warehouseId.toString(), code: warehouse?.code ?? "", name: warehouse?.name ?? "" },
    amounts: seesMoney ? { subtotalPaise, discountPaise, taxPaise, totalPaise, discountBps } : null,
    notes: order.notes,
    items: order.items.map((item) => ({
      productId: item.productId.toString(),
      sku: item.sku,
      name: item.name,
      quantity: item.quantity,
      taxRateBps: item.taxRateBps,
      available: stock.get(item.productId.toString()) ?? 0,
      price: seesMoney ? { unitPricePaise: item.unitPricePaise, totalPaise: item.totalPaise } : null,
    })),
    timeline: order.timeline.map(({ action, from, to, userId, approvedBy, at, reason }) => ({
      action, from, to, reason, user: nameOf(userId), approvedBy: approvedBy ? nameOf(approvedBy) : null, at: at.toISOString(),
    })),
    holdsStock,
    problem: hasProblem(order)
      ? order.problemItems!.map(({ productId, quantity }) => ({ productId: productId.toString(), quantity }))
      : null,
    shipment: order.shipment ?? null,
    createdBy: nameOf(order.createdBy),
    createdAt: order.createdAt.toISOString(),
    canEdit: order.status === "DRAFT" && mayWrite(context, order),
    // Without reserved stock there is nothing to pack.
    actions: availableActions(context, order).filter((action) => action !== "PACK" || holdsStock),
  };
}

export type EditableDraft = Pick<OrderDetail, "id" | "number" | "version" | "notes"> & {
  discountBps: number;
  customer: { id: string; name: string; code: string };
  warehouseId: string;
  items: { productId: string; sku: string; name: string; unitPricePaise: number; taxRateBps: number; quantity: number }[];
};

/** A draft for the editor, with today's prices: those are what saving will store. */
export async function getDraft(context: RequestContext, id: string): Promise<EditableDraft> {
  const order = await findVisible(context, id);
  if (order.status !== "DRAFT" || !mayWrite(context, order)) throw notFound("Order");
  const products = await ProductModel.find(
    scoped(context, { _id: { $in: order.items.map(({ productId }) => productId) } }),
    "sku name pricePaise taxRateBps",
  ).lean();
  return {
    id: order._id.toString(),
    number: order.number,
    version: order.version,
    discountBps: order.discountBps,
    notes: order.notes,
    customer: { id: order.customerId.toString(), name: order.customer.name, code: order.customer.code },
    warehouseId: order.warehouseId.toString(),
    items: order.items.flatMap(({ productId, quantity }) => {
      const product = products.find(({ _id }) => _id.equals(productId));
      if (!product) return [];
      const { sku, name, pricePaise, taxRateBps } = product;
      return [{ productId: productId.toString(), sku, name, unitPricePaise: pricePaise, taxRateBps, quantity }];
    }),
  };
}

async function findVisible(context: RequestContext, id: string) {
  authorize(context, "orders:read-approved");
  const order = await OrderModel.findOne(
    scoped(context, { _id: parseId(id, "Order"), ...visibleOrders(context) }),
  ).lean();
  if (!order) throw notFound("Order");
  return order;
}

/** Stock of some products in one warehouse, for the order editor. */
export async function getAvailability(context: RequestContext, warehouse: string, products: string[]) {
  authorize(context, "stock:read");
  const warehouseId = parseId(warehouse, "Warehouse");
  if (!(await WarehouseModel.exists(scoped(context, { _id: warehouseId })))) throw notFound("Warehouse");
  const stock = await availableIn(context, warehouseId, products.map((id) => new Types.ObjectId(id)));
  return Object.fromEntries(products.map((id) => [id, stock.get(id) ?? 0]));
}
