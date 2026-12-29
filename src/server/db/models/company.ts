import "server-only";
import mongoose, { type InferSchemaType, type Model, Schema } from "mongoose";

const companySchema = new Schema(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    /** Stable identifier used by the seed script. */
    slug: { type: String, required: true, lowercase: true, trim: true },
    /** Changed with every staff change, so concurrent changes conflict instead of interleaving. */
    staffRevision: { type: Number, required: true, default: 0 },
    /** The last order number given out. */
    lastOrderNumber: { type: Number, required: true, default: 0 },
  },
  { timestamps: true, strict: "throw" },
);

companySchema.index({ slug: 1 }, { unique: true });

export type Company = InferSchemaType<typeof companySchema>;
export const CompanyModel = (mongoose.models.Company as Model<Company>) ?? mongoose.model("Company", companySchema);
