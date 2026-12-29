import { Types } from "mongoose";
import type { OrderAction, OrderStatus } from "@/lib/orders";
import { priceLine, sumLines } from "@/lib/pricing";
import type { Customer } from "@/server/db/models/customer";
import type { Order, OrderEvent } from "@/server/db/models/order";
import type { Product } from "@/server/db/models/product";
import { customerFields } from "@/server/modules/orders/content";
import { formatOrderNumber } from "@/server/modules/orders/drafts";
import { buildSearchKeys } from "@/server/modules/search";
import { createRandom } from "./random";
import { PLACES, STORES } from "./stores";

type WithId<T> = T & { _id: Types.ObjectId };

const DAY = 24 * 60 * 60 * 1000;
const HISTORY_DAYS = 45;

export function buildCustomers(slug: string, companyId: Types.ObjectId, now: Date, seed: number): WithId<Customer>[] {
  const random = createRandom(seed);
  const { names, kinds } = STORES[slug]!;
  const created = new Date(now.getTime() - 100 * DAY);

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

/** The changes that lead to each status. Approved and later orders come with stock reservations. */
const STEPS: [weight: number, steps: [OrderAction, OrderStatus][]][] = [
  [15, []],
  [22, [["SUBMIT", "SUBMITTED"]]],
  [4, [["SUBMIT", "SUBMITTED"], ["WITHDRAW", "DRAFT"], ["SUBMIT", "SUBMITTED"]]],
  [12, [["SUBMIT", "SUBMITTED"], ["REJECT", "REJECTED"]]],
  [7, [["SUBMIT", "SUBMITTED"], ["CANCEL", "CANCELLED"]]],
];

const REASONS: Partial<Record<OrderAction, string[]>> = {
  REJECT: ["Earlier invoices are still unpaid", "Discount is too high for this quantity", "Duplicate of another order"],
  CANCEL: ["Store changed its mind", "Entered for the wrong store"],
};

type People = { admin: Types.ObjectId; sales: Types.ObjectId };
type Source = {
  companyId: Types.ObjectId;
  people: People;
  customers: WithId<Customer>[];
  products: WithId<Pick<Product, "sku" | "name" | "pricePaise" | "taxRateBps">>[];
  warehouseIds: Types.ObjectId[];
};

/** Orders that have not been approved, oldest first, with a complete history each. */
export function buildOrders(source: Source, now: Date, seed: number): WithId<Order>[] {
  const { companyId, people, customers, products, warehouseIds } = source;
  const random = createRandom(seed);
  const plans = STEPS.flatMap(([weight, steps]) => Array.from({ length: weight }, () => steps));
  const start = now.getTime() - HISTORY_DAYS * DAY;
  const gap = Math.floor((HISTORY_DAYS * DAY) / plans.length);

  return plans.map((_, index) => {
    // Takes plans in a scattered order, so statuses are mixed over time.
    const steps = plans[(index * 23) % plans.length]!;
    const number = formatOrderNumber(index + 1);
    const customer = random.pick(customers);
    const createdBy = random.chance(0.85) ? people.sales : people.admin;
    const discountBps = random.pick([0, 0, 0, 250, 500, 1000]);
    const chosen = new Set(Array.from({ length: random.integer(1, 6) }, () => random.pick(products)));
    const items = [...chosen].map(({ _id, sku, name, pricePaise, taxRateBps }) => {
      const line = { unitPricePaise: pricePaise, taxRateBps, quantity: random.integer(1, 12) * 2 };
      return { productId: _id, sku, name, ...line, ...priceLine(line, discountBps) };
    });

    const createdAt = new Date(start + index * gap);
    let at = createdAt.getTime();
    let status: OrderStatus = "DRAFT";
    const timeline: OrderEvent[] = [{ action: "CREATE", from: null, to: status, userId: createdBy, at: createdAt, reason: "" }];
    for (const [action, to] of steps) {
      // Four steps at most, each within a sixth of the gap, so none is later than now.
      at += random.integer(Math.floor(gap / 12), Math.floor(gap / 6));
      const reasons = REASONS[action];
      const userId = action === "REJECT" ? people.admin : createdBy;
      timeline.push({ action, from: status, to, userId, at: new Date(at), reason: reasons ? random.pick(reasons) : "" });
      status = to;
    }

    return {
      _id: new Types.ObjectId(),
      companyId,
      number,
      status,
      version: timeline.length,
      createdBy,
      customerId: customer._id,
      ...customerFields(number, customer),
      warehouseId: random.pick(warehouseIds),
      discountBps,
      notes: random.chance(0.3) ? "Please call before delivery." : "",
      items,
      ...sumLines(items),
      timeline,
      createdAt,
      updatedAt: new Date(at),
    };
  });
}
