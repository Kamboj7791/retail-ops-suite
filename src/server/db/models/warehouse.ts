import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";
import { tenantScope } from "../tenant-scope";

export type Warehouse = {
  companyId: Types.ObjectId;
  code: string;
  name: string;
  city: string;
  address: string;
  active: boolean;
  createdAt: Date;
  updatedAt: Date;
};

const warehouseSchema = new Schema<Warehouse>(
  {
    code: { type: String, required: true, uppercase: true, trim: true, maxlength: 32 },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    city: { type: String, required: true, trim: true, maxlength: 80 },
    address: { type: String, required: true, trim: true, maxlength: 300 },
    active: { type: Boolean, required: true, default: true },
  },
  { timestamps: true, strict: "throw" },
);

warehouseSchema.plugin(tenantScope);
warehouseSchema.index({ companyId: 1, code: 1 }, { unique: true });

export const WarehouseModel =
  (mongoose.models.Warehouse as Model<Warehouse>) ?? mongoose.model<Warehouse>("Warehouse", warehouseSchema);
