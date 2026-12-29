import "server-only";
import type { Types } from "mongoose";
import { UserModel } from "@/server/db/models/user";

/**
 * The only two lookups that are not limited to a company, because they are how the
 * company becomes known. Lint forbids `crossTenant` in any other file.
 */
export function findUserByEmail(email: string) {
  return UserModel.findOne({ email }, "+passwordHash active sessionVersion")
    .setOptions({ crossTenant: "authentication" })
    .lean();
}

export function findUserById(id: Types.ObjectId) {
  return UserModel.findOne({ _id: id }, "companyId name role active sessionVersion")
    .setOptions({ crossTenant: "authentication" })
    .lean();
}
