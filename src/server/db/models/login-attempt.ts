import "server-only";
import mongoose, { type InferSchemaType, type Model, Schema } from "mongoose";

/**
 * Counters that limit how often something may happen: failed sign-ins, and questions to the
 * assistant. Not company data: sign-in counts before a user is known.
 */
const loginAttemptSchema = new Schema(
  {
    /** A hash, so the collection holds no email or IP addresses. */
    _id: { type: String, required: true },
    count: { type: Number, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false, strict: "throw" },
);

loginAttemptSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export type LoginAttempt = InferSchemaType<typeof loginAttemptSchema>;
export const LoginAttemptModel =
  (mongoose.models.LoginAttempt as Model<LoginAttempt>) ?? mongoose.model("LoginAttempt", loginAttemptSchema);
