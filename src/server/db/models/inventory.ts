import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";
import { tenantScope } from "../tenant-scope";

/** Stock of one product in one warehouse. No record means no stock. */
export type Inventory = {
  companyId: Types.ObjectId;
  productId: Types.ObjectId;
  warehouseId: Types.ObjectId;
  /** Free to promise to new orders. */
  available: number;
  /** Physically present, but promised to an approved order. */
  reserved: number;
};

const inventorySchema = new Schema<Inventory>(
  {
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    warehouseId: { type: Schema.Types.ObjectId, ref: "Warehouse", required: true },
    available: { type: Number, required: true, default: 0, min: 0 },
    reserved: { type: Number, required: true, default: 0, min: 0 },
  },
  { versionKey: false, strict: "throw" },
);

inventorySchema.plugin(tenantScope);
inventorySchema.index({ companyId: 1, productId: 1, warehouseId: 1 }, { unique: true });
inventorySchema.index({ companyId: 1, warehouseId: 1, productId: 1 });

const wholeUnits = { bsonType: ["int", "long", "double"], minimum: 0, multipleOf: 1 };

/**
 * MongoDB itself refuses negative or fractional stock, whatever the application does.
 * Mongoose does not check `min` when a quantity is changed with `$inc`.
 */
export const INVENTORY_VALIDATOR = {
  $jsonSchema: {
    bsonType: "object",
    required: ["companyId", "productId", "warehouseId", "available", "reserved"],
    properties: { available: wholeUnits, reserved: wholeUnits },
  },
};

export const InventoryModel =
  (mongoose.models.Inventory as Model<Inventory>) ??
  mongoose.model<Inventory>("Inventory", inventorySchema, "inventory");
