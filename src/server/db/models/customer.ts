import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";
import { type Address, CUSTOMER_STATUSES, type CustomerStatus } from "@/lib/customers";
import { tenantScope } from "../tenant-scope";

/** A retail store that a company supplies. */
export type Customer = {
  companyId: Types.ObjectId;
  code: string;
  name: string;
  email: string;
  /** "+91" and ten digits. */
  phone: string;
  billingAddress: Address;
  shippingAddress: Address;
  status: CustomerStatus;
  searchKeys: string[];
  createdAt: Date;
  updatedAt: Date;
};

/** Also used for the copy of the address kept on each order. */
export const addressSchema = new Schema<Address>(
  {
    line1: { type: String, required: true, trim: true, maxlength: 120 },
    line2: { type: String, default: "", trim: true, maxlength: 120 },
    city: { type: String, required: true, trim: true, maxlength: 80 },
    state: { type: String, required: true, trim: true, maxlength: 80 },
    pincode: { type: String, required: true, match: /^[1-9]\d{5}$/ },
  },
  { _id: false, strict: "throw" },
);

const customerSchema = new Schema<Customer>(
  {
    code: { type: String, required: true, uppercase: true, trim: true, maxlength: 32 },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    email: { type: String, required: true, lowercase: true, trim: true, maxlength: 254 },
    phone: { type: String, required: true, match: /^\+91\d{10}$/ },
    billingAddress: { type: addressSchema, required: true },
    shippingAddress: { type: addressSchema, required: true },
    status: { type: String, enum: CUSTOMER_STATUSES, required: true, default: "ACTIVE" },
    searchKeys: { type: [String], required: true },
  },
  { timestamps: true, strict: "throw" },
);

customerSchema.plugin(tenantScope);
customerSchema.index({ companyId: 1, code: 1 }, { unique: true });
customerSchema.index({ companyId: 1, status: 1, name: 1, _id: 1 });
customerSchema.index({ companyId: 1, searchKeys: 1 });

export const CustomerModel =
  (mongoose.models.Customer as Model<Customer>) ?? mongoose.model<Customer>("Customer", customerSchema);
