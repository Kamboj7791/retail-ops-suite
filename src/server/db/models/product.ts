import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";
import { PRODUCT_STATUSES, type ProductStatus } from "@/lib/inventory";
import { DEFAULT_TAX_BPS, MAX_TAX_BPS } from "@/lib/pricing";
import { tenantScope } from "../tenant-scope";

export type Product = {
  companyId: Types.ObjectId;
  sku: string;
  name: string;
  description: string;
  category: string;
  /** Whole paise, so that no amount is ever rounded. */
  pricePaise: number;
  /** GST in basis points: 1800 is 18%. The price does not include it. */
  taxRateBps: number;
  /** The product is low when its available stock in all warehouses is at or below this. */
  reorderLevel: number;
  status: ProductStatus;
  /** Lowercase words of the name and SKU, so that prefix search can use an index. */
  searchKeys: string[];
  createdAt: Date;
  updatedAt: Date;
};

const wholeNumber = { validator: Number.isSafeInteger, message: "{PATH} must be a whole number." };

const productSchema = new Schema<Product>(
  {
    sku: { type: String, required: true, uppercase: true, trim: true, maxlength: 32 },
    name: { type: String, required: true, trim: true, maxlength: 120 },
    description: { type: String, default: "", trim: true, maxlength: 2000 },
    category: { type: String, required: true, trim: true, maxlength: 60 },
    pricePaise: { type: Number, required: true, min: 0, validate: wholeNumber },
    taxRateBps: { type: Number, required: true, min: 0, max: MAX_TAX_BPS, default: DEFAULT_TAX_BPS, validate: wholeNumber },
    reorderLevel: { type: Number, required: true, min: 0, validate: wholeNumber },
    status: { type: String, enum: PRODUCT_STATUSES, required: true, default: "ACTIVE" },
    searchKeys: { type: [String], required: true },
  },
  { timestamps: true, strict: "throw" },
);

productSchema.plugin(tenantScope);
productSchema.index({ companyId: 1, sku: 1 }, { unique: true });
// `_id` breaks ties, so one sorted page is read straight from the index.
productSchema.index({ companyId: 1, status: 1, name: 1, _id: 1 });
productSchema.index({ companyId: 1, status: 1, category: 1, name: 1, _id: 1 });
productSchema.index({ companyId: 1, searchKeys: 1 });

export const ProductModel =
  (mongoose.models.Product as Model<Product>) ?? mongoose.model<Product>("Product", productSchema);
