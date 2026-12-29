import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";

export type Session = {
  _id: string;
  userId: Types.ObjectId;
  /** The user's version at sign-in. The session ends when the user's version moves on. */
  sessionVersion: number;
  expiresAt: Date;
};

/** One record per sign-in. Not company data: it is read before the company is known. */
const sessionSchema = new Schema<Session>(
  {
    _id: { type: String, required: true },
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    sessionVersion: { type: Number, required: true },
    expiresAt: { type: Date, required: true },
  },
  { versionKey: false, strict: "throw" },
);

sessionSchema.index({ expiresAt: 1 }, { expireAfterSeconds: 0 });

export const SessionModel =
  (mongoose.models.Session as Model<Session>) ?? mongoose.model<Session>("Session", sessionSchema);
