import { Types } from "mongoose";
import { ADJUSTMENTS, type AdjustmentType } from "@/lib/inventory";
import { DEFAULT_TAX_BPS } from "@/lib/pricing";
import type { Inventory } from "@/server/db/models/inventory";
import type { Product } from "@/server/db/models/product";
import type { StockMovement } from "@/server/db/models/stock-movement";
import type { Warehouse } from "@/server/db/models/warehouse";
import { buildSearchKeys } from "@/server/modules/search";
import type { SeedInventory } from "./catalogue";
import { createRandom } from "./random";

type WithId<T> = T & { _id: Types.ObjectId };

const DAY = 24 * 60 * 60 * 1000;
const HISTORY_DAYS = 90;

const REASONS: Record<AdjustmentType, string[]> = {
  RECEIPT: ["Weekly supplier delivery", "Replenishment from supplier", "Purchase order received in full"],
  RETURN: ["Store returned unopened units", "Wrong item sent, returned to stock"],
  COUNT_SURPLUS: ["Cycle count found units in the wrong bay"],
  DAMAGE: ["Crushed in transit", "Water damage near the loading bay", "Packaging torn during picking"],
  COUNT_SHORTAGE: ["Cycle count below system quantity"],
};

/**
 * Builds a company's inventory by playing out a history, one movement at a time, so every
 * balance equals the sum of its movements. The same seed always gives the same data.
 */
export function buildInventory(
  { warehouses: warehouseList, categories }: SeedInventory,
  owner: { companyId: Types.ObjectId; staff: Types.ObjectId[] },
  now: Date,
  seed: number,
) {
  const random = createRandom(seed);
  const { companyId } = owner;
  const created = new Date(now.getTime() - (HISTORY_DAYS + 5) * DAY);
  const stamps = { companyId, createdAt: created, updatedAt: created };

  const warehouses: WithId<Warehouse>[] = warehouseList.map((warehouse) => ({
    _id: new Types.ObjectId(),
    ...stamps,
    ...warehouse,
    active: true,
  }));

  const products: WithId<Product>[] = categories.flatMap((category) =>
    category.items.flatMap(([itemCode, itemName, rupees, description]) =>
      category.variants.map(([variantCode, label, factor]) => {
        const name = `${itemName}, ${label}`;
        const sku = `${category.code}-${itemCode}-${variantCode}`;
        return {
          _id: new Types.ObjectId(),
          ...stamps,
          sku,
          name,
          description,
          category: category.name,
          // Whole rupees, as on a real price list.
          pricePaise: Math.round(rupees * factor) * 100,
          taxRateBps: DEFAULT_TAX_BPS,
          reorderLevel: random.pick([20, 30, 40, 60, 80]),
          status: "ACTIVE" as const,
          searchKeys: buildSearchKeys(name, sku),
        };
      }),
    ),
  );

  const inventory: WithId<Inventory>[] = [];
  const movements: WithId<StockMovement>[] = [];

  for (const product of products) {
    const runningLow = random.chance(0.14);
    const main = random.integer(0, warehouses.length - 1);
    warehouses.forEach((warehouse, index) => {
      if (index !== main && random.chance(0.2)) return;

      let available = 0;
      let time = now.getTime() - HISTORY_DAYS * DAY + random.integer(0, 6 * DAY);
      const move = (type: AdjustmentType, wanted: number, reason: string) => {
        const { direction } = ADJUSTMENTS[type];
        const quantity = direction === 1 ? wanted : Math.min(wanted, available);
        if (quantity === 0) return;
        const quantityChange = direction * quantity;
        movements.push({
          _id: new Types.ObjectId(),
          companyId,
          productId: product._id,
          warehouseId: warehouse._id,
          userId: random.pick(owner.staff),
          type,
          previousQuantity: available,
          quantityChange,
          newQuantity: available + quantityChange,
          reason,
          createdAt: new Date(time),
        });
        available += quantityChange;
      };

      const level = product.reorderLevel;
      move(
        "RECEIPT",
        runningLow
          ? random.integer(1, Math.floor(level / warehouses.length))
          : random.integer(level * 2, level * 7),
        "Opening stock",
      );
      const events = runningLow ? random.integer(0, 2) : random.integer(1, 5);
      for (let left = events; left > 0; left -= 1) {
        // Spread over the time that is left, so the history reaches up to its end.
        time += random.integer(1, Math.floor((now.getTime() - time) / left));
        const type = runningLow
          ? random.pick<AdjustmentType>(["DAMAGE", "COUNT_SHORTAGE"])
          : random.pick<AdjustmentType>(["RECEIPT", "RECEIPT", "RECEIPT", "RETURN", "DAMAGE", "COUNT_SHORTAGE", "COUNT_SURPLUS"]);
        const wanted = type === "RECEIPT" ? random.integer(2, 12) * 10 : random.integer(1, 6);
        move(type, wanted, random.pick(REASONS[type]));
      }

      inventory.push({
        _id: new Types.ObjectId(),
        companyId,
        productId: product._id,
        warehouseId: warehouse._id,
        available,
        reserved: 0,
      });
    });
  }

  return { warehouses, products, inventory, movements };
}
