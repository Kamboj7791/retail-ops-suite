import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";
import { emailSchema, normalizeEmail } from "@/server/auth/email";
import { ROLES, type Role } from "@/server/auth/permissions";
import { tenantScope } from "../tenant-scope";

export type User = {
  companyId: Types.ObjectId;
  name: string;
  email: string;
  passwordHash: string;
  role: Role;
  active: boolean;
  /** Raised to end every existing session of this user. */
  sessionVersion: number;
  createdAt: Date;
  updatedAt: Date;
};

const userSchema = new Schema<User>(
  {
    name: { type: String, required: true, trim: true, maxlength: 120 },
    // The setter runs on creates, updates and filters alike.
    email: {
      type: String,
      required: true,
      set: normalizeEmail,
      validate: { validator: (email: string) => emailSchema.safeParse(email).success, message: "Invalid email address." },
    },
    // Never loaded unless a query asks for it by name.
    passwordHash: { type: String, required: true, select: false },
    role: { type: String, enum: ROLES, required: true },
    active: { type: Boolean, required: true, default: true },
    sessionVersion: { type: Number, required: true, default: 0 },
  },
  { timestamps: true, strict: "throw" },
);

userSchema.plugin(tenantScope);
// Unique across companies: sign-in finds the user before the company is known.
userSchema.index({ email: 1 }, { unique: true });
userSchema.index({ companyId: 1, name: 1 });

export const UserModel = (mongoose.models.User as Model<User>) ?? mongoose.model<User>("User", userSchema);
