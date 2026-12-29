import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";
import { tenantScope } from "../tenant-scope";

/** Remembers the answer to a change, so that a repeated request does not repeat it. */
export type IdempotencyKey = {
  companyId: Types.ObjectId;
  userId: Types.ObjectId;
  key: string;
  requestHash: string;
  response: unknown;
  createdAt: Date;
};

const DAY_SECONDS = 24 * 60 * 60;

const idempotencyKeySchema = new Schema<IdempotencyKey>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    key: { type: String, required: true },
    requestHash: { type: String, required: true },
    response: { type: Schema.Types.Mixed },
    createdAt: { type: Date, required: true, default: Date.now },
  },
  { versionKey: false, strict: "throw" },
);

idempotencyKeySchema.plugin(tenantScope);
idempotencyKeySchema.index({ companyId: 1, userId: 1, key: 1 }, { unique: true });
idempotencyKeySchema.index({ createdAt: 1 }, { expireAfterSeconds: DAY_SECONDS });

export const IdempotencyKeyModel =
  (mongoose.models.IdempotencyKey as Model<IdempotencyKey>) ??
  mongoose.model<IdempotencyKey>("IdempotencyKey", idempotencyKeySchema);
