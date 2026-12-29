import "server-only";
import mongoose, { type Model, type Query, Schema, type Types } from "mongoose";
import type { Address } from "@/lib/customers";
import { ORDER_ACTIONS, ORDER_STATUSES, type OrderAction, type OrderStatus, STATUS_LABELS } from "@/lib/orders";
import { type LineAmounts, MAX_DISCOUNT_BPS, type OrderTotals } from "@/lib/pricing";
import { tenantScope } from "../tenant-scope";
import { addressSchema } from "./customer";

/** One product on an order, with a copy of everything that decides its amount. */
export type OrderItem = LineAmounts & {
  productId: Types.ObjectId;
  sku: string;
  name: string;
  unitPricePaise: number;
  taxRateBps: number;
  quantity: number;
};

export type OrderCustomer = {
  code: string;
  name: string;
  email: string;
  phone: string;
  billingAddress: Address;
  shippingAddress: Address;
};

/** One step in the life of an order. */
export type OrderEvent = {
  /** RESERVE: stock added later to an order approved before approvals reserved stock. */
  action: "CREATE" | "RESERVE" | OrderAction;
  from: OrderStatus | null;
  to: OrderStatus;
  /** Null when the system did it, which only happens for RESERVE. */
  userId: Types.ObjectId | null;
  /** Only on RESERVE: who approved the order earlier. They did not make this change. */
  approvedBy?: Types.ObjectId;
  at: Date;
  reason: string;
};

export type OrderQuantity = { productId: Types.ObjectId; quantity: number };
export type Shipment = { carrier: string; reference: string };

export type Order = OrderTotals & {
  companyId: Types.ObjectId;
  /** "SO-000123", counted per company. */
  number: string;
  status: OrderStatus;
  /** Goes up with every change, so nobody can act on a version they have not seen. */
  version: number;
  createdBy: Types.ObjectId;
  customerId: Types.ObjectId;
  /** Copied from the customer, and fixed once the order is submitted. */
  customer: OrderCustomer;
  warehouseId: Types.ObjectId;
  discountBps: number;
  notes: string;
  items: OrderItem[];
  /** Damaged or missing units, as last reported while the order was approved. */
  problemItems?: OrderQuantity[];
  /** What the warehouse counted. Equal to the ordered quantities. */
  packedItems?: OrderQuantity[];
  shipment?: Shipment;
  timeline: OrderEvent[];
  searchKeys: string[];
  createdAt: Date;
  updatedAt: Date;
};

const wholeNumber = { validator: Number.isSafeInteger, message: "{PATH} must be a whole number." };
const amount = { type: Number, required: true, min: 0, validate: wholeNumber };

const itemSchema = new Schema<OrderItem>(
  {
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    sku: { type: String, required: true },
    name: { type: String, required: true },
    unitPricePaise: amount,
    taxRateBps: amount,
    quantity: { ...amount, min: 1 },
    grossPaise: amount,
    discountPaise: amount,
    taxPaise: amount,
    totalPaise: amount,
  },
  { _id: false, strict: "throw" },
);

const eventSchema = new Schema<OrderEvent>(
  {
    action: { type: String, enum: ["CREATE", "RESERVE", ...ORDER_ACTIONS], required: true },
    from: { type: String, enum: [...ORDER_STATUSES, null], default: null },
    to: { type: String, enum: ORDER_STATUSES, required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", default: null },
    approvedBy: { type: Schema.Types.ObjectId, ref: "User" },
    at: { type: Date, required: true, default: Date.now },
    reason: { type: String, default: "", trim: true, maxlength: 300 },
  },
  { _id: false, strict: "throw" },
);

eventSchema.pre("validate", function () {
  const bySystem = this.userId === null;
  if (bySystem !== Boolean(this.approvedBy) || bySystem !== (this.action === "RESERVE")) {
    this.invalidate("userId", "A user is required, except for a late reservation, which names the approver.");
  }
});

const quantitySchema = new Schema<OrderQuantity>(
  {
    productId: { type: Schema.Types.ObjectId, ref: "Product", required: true },
    quantity: { ...amount, min: 1 },
  },
  { _id: false, strict: "throw" },
);

const orderSchema = new Schema<Order>(
  {
    number: { type: String, required: true, immutable: true },
    status: { type: String, enum: ORDER_STATUSES, required: true, default: "DRAFT" },
    version: { type: Number, required: true, default: 1 },
    createdBy: { type: Schema.Types.ObjectId, ref: "User", required: true, immutable: true },
    customerId: { type: Schema.Types.ObjectId, ref: "Customer", required: true },
    customer: {
      type: new Schema<OrderCustomer>(
        {
          code: { type: String, required: true },
          name: { type: String, required: true },
          email: { type: String, required: true },
          phone: { type: String, required: true },
          billingAddress: { type: addressSchema, required: true },
          shippingAddress: { type: addressSchema, required: true },
        },
        { _id: false, strict: "throw" },
      ),
      required: true,
    },
    warehouseId: { type: Schema.Types.ObjectId, ref: "Warehouse", required: true },
    discountBps: { ...amount, max: MAX_DISCOUNT_BPS },
    notes: { type: String, default: "", trim: true, maxlength: 1000 },
    items: { type: [itemSchema], required: true },
    subtotalPaise: amount,
    discountPaise: amount,
    taxPaise: amount,
    totalPaise: amount,
    problemItems: { type: [quantitySchema], default: undefined },
    packedItems: { type: [quantitySchema], default: undefined },
    shipment: {
      type: new Schema<Shipment>(
        {
          carrier: { type: String, required: true, trim: true, maxlength: 80 },
          reference: { type: String, default: "", trim: true, maxlength: 80 },
        },
        { _id: false, strict: "throw" },
      ),
    },
    timeline: { type: [eventSchema], required: true },
    searchKeys: { type: [String], required: true },
  },
  { timestamps: true, versionKey: false, strict: "throw" },
);

/** What the customer agreed to. It may only change while the order is a draft. */
const AGREED = [
  "customerId", "customer", "warehouseId", "discountBps", "notes", "items",
  "subtotalPaise", "discountPaise", "taxPaise", "totalPaise",
];

/** The only status in which each of these fields may change. */
const CHANGES_WHILE = new Map<string, OrderStatus>([
  ...AGREED.map((field) => [field, "DRAFT"] as const),
  ["problemItems", "APPROVED"],
  ["packedItems", "APPROVED"],
  ["shipment", "PACKED"],
]);

/**
 * A second barrier behind the service. Whatever code runs the update, it can only add to
 * the timeline, and can only change each field above in the status where that belongs.
 */
orderSchema.pre(["updateOne", "updateMany", "findOneAndUpdate"], function (this: Query<unknown, Order>) {
  const update = this.getUpdate();
  if (!update || Array.isArray(update)) throw new Error("Orders cannot be changed with a pipeline.");
  for (const [operator, fields] of Object.entries(update)) {
    for (const path of operator.startsWith("$") ? Object.keys(fields as object) : [operator]) {
      const field = path.split(".")[0]!;
      if (field === "timeline" && operator !== "$push") throw new Error("Order history cannot be changed.");
      const status = CHANGES_WHILE.get(field);
      if (status && operator !== "$setOnInsert" && this.getFilter().status !== status) {
        throw new Error(`The ${field} of an order can only change while it is ${STATUS_LABELS[status].toLowerCase()}.`);
      }
    }
  }
});
orderSchema.pre(
  ["replaceOne", "findOneAndReplace", "findOneAndDelete", "deleteOne", "deleteMany"],
  { query: true, document: true },
  () => {
    throw new Error("Orders cannot be replaced or deleted.");
  },
);
orderSchema.pre("save", function () {
  if (!this.isNew) throw new Error("Change orders with updateOne, which checks what may change.");
});
orderSchema.pre("bulkWrite", function (operations: unknown) {
  if ((operations as object[]).some((operation) => !("insertOne" in operation))) {
    throw new Error("Orders cannot be changed in bulk.");
  }
});

orderSchema.plugin(tenantScope);
orderSchema.index({ companyId: 1, number: 1 }, { unique: true });
orderSchema.index({ companyId: 1, createdAt: -1, _id: -1 });
orderSchema.index({ companyId: 1, status: 1, createdAt: -1, _id: -1 });
orderSchema.index({ companyId: 1, status: 1, totalPaise: -1, _id: -1 });
orderSchema.index({ companyId: 1, totalPaise: -1, _id: -1 });
orderSchema.index({ companyId: 1, customerId: 1, createdAt: -1, _id: -1 });
orderSchema.index({ companyId: 1, searchKeys: 1 });

export const OrderModel = (mongoose.models.Order as Model<Order>) ?? mongoose.model<Order>("Order", orderSchema);
