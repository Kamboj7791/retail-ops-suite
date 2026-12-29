import { Types } from "mongoose";
import type { OrderAction, OrderStatus } from "@/lib/orders";
import { priceLine, sumLines } from "@/lib/pricing";
import type { Customer } from "@/server/db/models/customer";
import type { Inventory } from "@/server/db/models/inventory";
import type { Order } from "@/server/db/models/order";
import type { Product } from "@/server/db/models/product";
import type { StockMovement } from "@/server/db/models/stock-movement";
import { customerFields } from "@/server/modules/orders/content";
import { formatOrderNumber } from "@/server/modules/orders/drafts";
import { buildSearchKeys } from "@/server/modules/search";
import { createRandom, type Random } from "./random";
import { PLACES, STORES } from "./stores";

type WithId<T> = T & { _id: Types.ObjectId };

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
/** Orders fill the last days. The inventory history ends where they begin. */
export const ORDER_DAYS = 60;
const ORDERS_PER_COMPANY = 1050;

export function buildCustomers(slug: string, companyId: Types.ObjectId, now: Date, seed: number): WithId<Customer>[] {
  const random = createRandom(seed);
  const { names, kinds } = STORES[slug]!;
  const created = new Date(now.getTime() - (ORDER_DAYS + 40) * DAY);

  return kinds.flatMap((kind, kindIndex) =>
    names.map((first, index) => {
      const count = kindIndex * names.length + index + 1;
      const name = `${first} ${kind}`;
      const code = `CUS-${String(count).padStart(3, "0")}`;
      const email = `orders@${name.toLowerCase().replaceAll(" ", "-")}.example`;
      const phone = `+91${String(count).padStart(10, "0")}`;
      const [city, state, pincode] = random.pick(PLACES[slug]!);
      const billingAddress = { line1: `${random.integer(1, 199)} Example Road`, line2: "", city, state, pincode };
      // Some stores take deliveries at a back entrance or store room.
      const shippingAddress = random.chance(0.25) ? { ...billingAddress, line2: "Rear loading gate" } : billingAddress;
      return {
        _id: new Types.ObjectId(),
        companyId,
        code,
        name,
        email,
        phone,
        billingAddress,
        shippingAddress,
        status: "ACTIVE" as const,
        searchKeys: buildSearchKeys(name, code, email, phone.slice(3), city),
        createdAt: created,
        updatedAt: created,
      };
    }),
  );
}

type Step = [action: OrderAction, to: OrderStatus, afterHours: [from: number, to: number]];

const SUBMIT: Step = ["SUBMIT", "SUBMITTED", [0.2, 6]];
const APPROVE: Step = ["APPROVE", "APPROVED", [1, 30]];
const PACK: Step = ["PACK", "PACKED", [2, 30]];
const DISPATCH: Step = ["DISPATCH", "DISPATCHED", [1, 24]];
const DELIVER: Step = ["DELIVER", "DELIVERED", [24, 96]];

/** What becomes of an order, given enough time, and how many in 100 go that way. */
const COURSES: [weight: number, steps: Step[]][] = [
  [75, [SUBMIT, APPROVE, PACK, DISPATCH, DELIVER]],
  [4, [SUBMIT, ["WITHDRAW", "DRAFT", [1, 5]], SUBMIT, APPROVE, PACK, DISPATCH, DELIVER]],
  [6, [SUBMIT, ["REJECT", "REJECTED", [2, 30]]]],
  [3, [SUBMIT, ["CANCEL", "CANCELLED", [1, 20]]]],
  [2, [SUBMIT, APPROVE, ["CANCEL", "CANCELLED", [2, 24]]]],
  [1, [SUBMIT, APPROVE, PACK, ["CANCEL", "CANCELLED", [1, 12]]]],
  [1, [SUBMIT, APPROVE, ["REPORT", "APPROVED", [2, 20]], ["CANCEL", "CANCELLED", [1, 12]]]],
  [2, []],
  [4, [SUBMIT]],
  [2, [SUBMIT, APPROVE]],
];

const REASONS: Partial<Record<OrderAction, string[]>> = {
  REJECT: ["Earlier invoices are still unpaid", "Discount is too high for this quantity", "Duplicate of another order"],
  CANCEL: ["Store changed its mind", "Store closed for renovation", "Entered for the wrong store"],
  REPORT: ["Carton crushed in the rack", "Units missing from the bay"],
};
const CARRIERS = ["Own vehicle", "BlueLine Cargo (demo)", "Southway Freight (demo)", "Metro Parcels (demo)"];

type Source = {
  companyId: Types.ObjectId;
  people: { admin: Types.ObjectId; sales: Types.ObjectId; warehouse: Types.ObjectId };
  customers: WithId<Customer>[];
  products: WithId<Pick<Product, "sku" | "name" | "pricePaise" | "taxRateBps" | "reorderLevel">>[];
  inventory: WithId<Inventory>[];
};

/**
 * Plays the orders through time, one step after another across all of them, under the
 * same rules as the application. So every order, its history, the stock and the stock history
 * agree. Steps that would lie in the future have not happened yet.
 */
export function buildOrders(source: Source, now: Date, seed: number) {
  const { companyId, people, customers, products, inventory } = source;
  const random = createRandom(seed);
  const stock = new StockBook(source, random);
  const productById = new Map(products.map((product) => [product._id.toString(), product]));

  // Products that run low stay low, so that the low stock list has something to show.
  const totals = new Map<string, number>();
  for (const { productId, available } of inventory) {
    totals.set(productId.toString(), (totals.get(productId.toString()) ?? 0) + available);
  }
  const wellStocked = inventory.filter(({ productId }) => totals.get(productId.toString())! > productById.get(productId.toString())!.reorderLevel);
  const warehouseIds = [...new Set(wellStocked.map(({ warehouseId }) => warehouseId.toString()))];

  const courses = COURSES.flatMap(([weight, steps]) => Array.from({ length: weight }, () => steps));
  const start = now.getTime() - ORDER_DAYS * DAY;
  const gap = Math.floor((ORDER_DAYS * DAY - HOUR) / ORDERS_PER_COMPANY);
  const orders: WithId<Order>[] = [];
  const queue: { at: number; order: number; step: Step | null }[] = [];
  for (let index = 0; index < ORDERS_PER_COMPANY; index += 1) {
    let at = start + index * gap;
    queue.push({ at, order: index, step: null });
    for (const step of random.pick(courses)) {
      const [from, to] = step[2];
      at += random.integer(from * HOUR, to * HOUR);
      if (at < now.getTime() - HOUR) queue.push({ at, order: index, step });
      else break;
    }
  }
  queue.sort((a, b) => a.at - b.at || a.order - b.order);

  for (const { at, order: index, step } of queue) {
    const time = stock.tick(at);
    if (step === null) {
      orders[index] = newOrder(index, time);
      continue;
    }
    const order = orders[index]!;
    const [action, to] = step;
    const reason = REASONS[action] ? random.pick(REASONS[action]) : "";

    if (action === "APPROVE") stock.reserve(order);
    if (action === "REPORT") order.problemItems = [{ productId: order.items[0]!.productId, quantity: 1 }];
    if (action === "PACK") order.packedItems = order.items.map(({ productId, quantity }) => ({ productId, quantity }));
    if (action === "DISPATCH") {
      const carrier = random.pick(CARRIERS);
      order.shipment = { carrier, reference: carrier === CARRIERS[0] ? "" : `DEMO-${random.integer(100_000, 999_999)}` };
      stock.dispatch(order);
    }
    if (action === "CANCEL" && order.status !== "SUBMITTED") stock.release(order, reason);

    const userId = ["SUBMIT", "WITHDRAW"].includes(action)
      ? order.createdBy
      : ["REPORT", "PACK", "DISPATCH", "DELIVER"].includes(action)
        ? people.warehouse
        : people.admin;
    order.timeline.push({ action, from: order.status, to, userId, at: stock.now(), reason });
    order.status = to;
    order.version += 1;
    order.updatedAt = stock.now();
  }
  return { orders, movements: stock.movements };

  function newOrder(index: number, createdAt: Date): WithId<Order> {
    const number = formatOrderNumber(index + 1);
    const customer = random.pick(customers);
    const createdBy = random.chance(0.85) ? people.sales : people.admin;
    const discountBps = random.pick([0, 0, 0, 250, 500, 1000]);
    const warehouseId = random.pick(warehouseIds);
    const here = wellStocked.filter((row) => row.warehouseId.toString() === warehouseId);
    const chosen = new Set(Array.from({ length: random.integer(1, 6) }, () => random.pick(here).productId.toString()));
    const items = [...chosen].map((id) => {
      const { _id, sku, name, pricePaise, taxRateBps } = productById.get(id)!;
      const line = { unitPricePaise: pricePaise, taxRateBps, quantity: random.integer(1, 12) * 2 };
      return { productId: _id, sku, name, ...line, ...priceLine(line, discountBps) };
    });
    return {
      _id: new Types.ObjectId(),
      companyId,
      number,
      status: "DRAFT",
      version: 1,
      createdBy,
      customerId: customer._id,
      ...customerFields(number, customer),
      warehouseId: new Types.ObjectId(warehouseId),
      discountBps,
      notes: random.chance(0.3) ? "Please call before delivery." : "",
      items,
      ...sumLines(items),
      timeline: [{ action: "CREATE", from: null, to: "DRAFT", userId: createdBy, at: createdAt, reason: "" }],
      createdAt,
      updatedAt: createdAt,
    };
  }
}

/** The stock while the orders are played, and the history entry for every change to it. */
class StockBook {
  readonly movements: WithId<StockMovement>[] = [];
  private clock = 0;
  private readonly rows: Map<string, WithId<Inventory>>;
  private readonly reorderLevels: Map<string, number>;

  constructor(
    private readonly source: Source,
    private readonly random: Random,
  ) {
    this.rows = new Map(source.inventory.map((row) => [`${row.warehouseId}/${row.productId}`, row]));
    this.reorderLevels = new Map(source.products.map(({ _id, reorderLevel }) => [_id.toString(), reorderLevel]));
  }

  now = () => new Date(this.clock);

  /** Moves to a time, but never backwards: every change gets its own moment. */
  tick(at = 0): Date {
    this.clock = Math.max(this.clock + 1, at);
    return this.now();
  }

  reserve(order: WithId<Order>) {
    for (const { productId, quantity } of order.items) {
      if (this.row(order, productId).available < quantity) this.receive(order, productId);
    }
    this.tick();
    for (const { productId, quantity } of order.items) this.move(order, productId, "RESERVE", -quantity, quantity, "Order approved");
  }

  dispatch(order: WithId<Order>) {
    for (const { productId, quantity } of order.items) this.move(order, productId, "DISPATCH", 0, -quantity, "Order dispatched");
  }

  release(order: WithId<Order>, reason: string) {
    for (const { productId, quantity } of order.items) {
      const lost = order.problemItems?.find((row) => row.productId.equals(productId))?.quantity ?? 0;
      this.move(order, productId, "RELEASE", quantity - lost, lost - quantity, reason);
      if (lost > 0) this.move(order, productId, "WRITE_OFF", 0, -lost, reason);
    }
  }

  private receive(order: WithId<Order>, productId: Types.ObjectId) {
    const quantity = this.reorderLevels.get(productId.toString())! * this.random.integer(3, 7);
    this.tick();
    this.move(order, productId, "RECEIPT", quantity, 0, "Replenishment from supplier");
  }

  private row = ({ warehouseId }: Order, productId: Types.ObjectId) => this.rows.get(`${warehouseId}/${productId}`)!;

  private move(
    order: WithId<Order>,
    productId: Types.ObjectId,
    type: StockMovement["type"],
    available: number,
    reserved: number,
    reason: string,
  ) {
    const row = this.row(order, productId);
    const { companyId, people } = this.source;
    this.movements.push({
      _id: new Types.ObjectId(),
      companyId,
      productId,
      warehouseId: order.warehouseId,
      userId: type === "RECEIPT" || type === "DISPATCH" ? people.warehouse : people.admin,
      type,
      previousQuantity: row.available,
      quantityChange: available,
      newQuantity: row.available + available,
      previousReserved: row.reserved,
      reservedChange: reserved,
      newReserved: row.reserved + reserved,
      ...(type !== "RECEIPT" && { orderId: order._id, orderNumber: order.number }),
      reason,
      createdAt: this.now(),
    });
    row.available += available;
    row.reserved += reserved;
  }
}
