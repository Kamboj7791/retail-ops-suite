import { describe, expect, it } from "vitest";
import { Types } from "mongoose";
import { buildInventory } from "../../scripts/seed/build-inventory";
import { buildCustomers, buildOrders, ORDER_DAYS } from "../../scripts/seed/build-orders";
import { INVENTORY } from "../../scripts/seed/catalogue";

const NOW = new Date("2026-12-01T12:00:00Z");

/** One company's data without the random database ids. */
function build() {
  const companyId = new Types.ObjectId();
  const [admin, sales, warehouse] = [new Types.ObjectId(), new Types.ObjectId(), new Types.ObjectId()];
  const end = new Date(NOW.getTime() - ORDER_DAYS * 24 * 60 * 60 * 1000);
  const { products, inventory } = buildInventory(INVENTORY.meridian!, { companyId, staff: [admin, warehouse] }, end, 1);
  const customers = buildCustomers("meridian", companyId, NOW, 2);
  const people = { admin, sales, warehouse };
  const { orders, movements } = buildOrders({ companyId, people, customers, products, inventory }, NOW, 3);
  return {
    orders: orders.map(({ number, status, totalPaise, createdAt, items, timeline, customer }) => ({
      number, status, totalPaise, createdAt, customer: customer.code,
      items: items.map(({ sku, quantity }) => [sku, quantity]),
      steps: timeline.map(({ action, at, reason }) => [action, at, reason]),
    })),
    movements: movements.map(({ type, previousQuantity, newQuantity, newReserved, createdAt, orderNumber }) => [
      type, previousQuantity, newQuantity, newReserved, createdAt, orderNumber,
    ]),
  };
}

describe("demo orders", () => {
  it("are the same every time they are built", () => {
    const first = build();
    expect(first.orders.length).toBeGreaterThanOrEqual(1000);
    expect(build()).toEqual(first);
  });
});
