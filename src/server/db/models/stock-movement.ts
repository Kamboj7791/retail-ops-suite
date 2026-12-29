import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";
import { ADJUSTMENT_TYPES, type AdjustmentType } from "@/lib/inventory";
import { appendOnly } from "../append-only";
import { tenantScope } from "../tenant-scope";

/** One change to the available stock of a product in a warehouse, and who made it. */
export type StockMovement = {
  companyId: Types.ObjectId;
  productId: Types.ObjectId;
  warehouseId: Types.ObjectId;
  userId: Types.ObjectId;
  type: AdjustmentType;
  previousQuantity: number;
  quantityChange: number;
  newQuantity: number;
  reason: string;
  createdAt: Date;
};

const stockMovementSchema = new Schema<StockMovement>(
  {
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    warehouseId: { type: Schema.Types.ObjectId, ref: "Warehouse", required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    type: { type: String, enum: ADJUSTMENT_TYPES, required: true },
    previousQuantity: { type: Number, required: true, min: 0 },
    quantityChange: { type: Number, required: true },
    newQuantity: { type: Number, required: true, min: 0 },
    reason: { type: String, required: true, trim: true, maxlength: 200 },
    createdAt: { type: Date, required: true, default: Date.now },
  },
  { versionKey: false, strict: "throw" },
);

stockMovementSchema.pre("validate", function () {
  if (this.newQuantity !== this.previousQuantity + this.quantityChange) {
    this.invalidate("newQuantity", "The new quantity must equal the previous quantity plus the change.");
  }
});

stockMovementSchema.plugin(tenantScope);
stockMovementSchema.plugin(appendOnly);
stockMovementSchema.index({ companyId: 1, createdAt: -1, _id: -1 });
stockMovementSchema.index({ companyId: 1, productId: 1, createdAt: -1, _id: -1 });
stockMovementSchema.index({ companyId: 1, warehouseId: 1, createdAt: -1, _id: -1 });

export const StockMovementModel =
  (mongoose.models.StockMovement as Model<StockMovement>) ??
  mongoose.model<StockMovement>("StockMovement", stockMovementSchema, "stockmovements");
