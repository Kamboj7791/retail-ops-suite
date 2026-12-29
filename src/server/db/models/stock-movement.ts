import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";
import { MOVEMENT_TYPES, type MovementType, ORDER_MOVEMENTS } from "@/lib/inventory";
import { appendOnly } from "../append-only";
import { tenantScope } from "../tenant-scope";

/** One change to the stock of a product in a warehouse, and who made it. */
export type StockMovement = {
  companyId: Types.ObjectId;
  productId: Types.ObjectId;
  warehouseId: Types.ObjectId;
  /** Null when the system did it: stock reserved later for an order that was already approved. */
  userId: Types.ObjectId | null;
  /** Only when the system did it: who approved the order earlier. */
  approvedBy?: Types.ObjectId;
  type: MovementType;
  /** Available units before the change, the change, and after it. */
  previousQuantity: number;
  quantityChange: number;
  newQuantity: number;
  /** The same for reserved units. Missing on records from before reservations, when all were 0. */
  previousReserved?: number;
  reservedChange?: number;
  newReserved?: number;
  /** Only on changes made by an order. */
  orderId?: Types.ObjectId;
  orderNumber?: string;
  reason: string;
  createdAt: Date;
};

const stockMovementSchema = new Schema<StockMovement>(
  {
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    warehouseId: { type: Schema.Types.ObjectId, ref: "Warehouse", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    approvedBy: { type: Schema.Types.ObjectId, ref: "User" },
    type: { type: String, enum: MOVEMENT_TYPES, required: true },
    previousQuantity: { type: Number, required: true, min: 0 },
    quantityChange: { type: Number, required: true },
    newQuantity: { type: Number, required: true, min: 0 },
    previousReserved: { type: Number, default: 0, min: 0 },
    reservedChange: { type: Number, default: 0 },
    newReserved: { type: Number, default: 0, min: 0 },
    orderId: { type: Schema.Types.ObjectId, ref: "Order" },
    orderNumber: { type: String },
    reason: { type: String, required: true, trim: true, maxlength: 300 },
    createdAt: { type: Date, required: true, default: Date.now },
  },
  { versionKey: false, strict: "throw" },
);

stockMovementSchema.pre("validate", function () {
  if (this.newQuantity !== this.previousQuantity + this.quantityChange) {
    this.invalidate("newQuantity", "The new quantity must equal the previous quantity plus the change.");
  }
  if (this.newReserved !== this.previousReserved! + this.reservedChange!) {
    this.invalidate("newReserved", "The new reserved quantity must equal the previous one plus the change.");
  }
  if (this.type in ORDER_MOVEMENTS !== Boolean(this.orderId)) {
    this.invalidate("orderId", "Order changes, and only those, belong to an order.");
  }
  const bySystem = this.userId === null;
  if (bySystem !== Boolean(this.approvedBy) || (bySystem && this.type !== "RESERVE")) {
    this.invalidate("userId", "A user is required, except for a late reservation, which names the approver.");
  }
});

stockMovementSchema.plugin(tenantScope);
stockMovementSchema.plugin(appendOnly);
stockMovementSchema.index({ companyId: 1, createdAt: -1, _id: -1 });
stockMovementSchema.index({ companyId: 1, productId: 1, createdAt: -1, _id: -1 });
stockMovementSchema.index({ companyId: 1, warehouseId: 1, createdAt: -1, _id: -1 });
stockMovementSchema.index({ companyId: 1, type: 1, createdAt: -1, _id: -1 });

// An order reserves, releases and dispatches each product at most once, whatever the code does.
stockMovementSchema.index(
  { companyId: 1, orderId: 1, type: 1, productId: 1, warehouseId: 1 },
  { unique: true, partialFilterExpression: { orderId: { $exists: true } } },
);

export const StockMovementModel =
  (mongoose.models.StockMovement as Model<StockMovement>) ??
  mongoose.model<StockMovement>("StockMovement", stockMovementSchema, "stockmovements");
