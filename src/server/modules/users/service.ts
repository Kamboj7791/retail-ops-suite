import "server-only";
import type { Types } from "mongoose";
import type { RequestContext } from "@/server/auth/context";
import { authorize, type Role } from "@/server/auth/permissions";
import { CompanyModel } from "@/server/db/models/company";
import { UserModel } from "@/server/db/models/user";
import { notFound, parseId } from "@/server/db/object-id";
import { scoped } from "@/server/db/tenant-scope";
import { withTransaction } from "@/server/db/transaction";
import { AppError } from "@/server/errors/app-error";
import type { UpdateUserInput } from "./schema";

export type UserSummary = { id: string; name: string; email: string; role: Role; active: boolean };

const SUMMARY_FIELDS = "name email role active";

export async function listUsers(context: RequestContext): Promise<UserSummary[]> {
  authorize(context, "users:manage");
  const users = await UserModel.find(scoped(context), SUMMARY_FIELDS).sort({ name: 1 }).lean();
  return users.map(toSummary);
}

/** Changes a colleague's role or access. It applies to their very next request. */
export async function updateUser(context: RequestContext, id: string, changes: UpdateUserInput): Promise<UserSummary> {
  authorize(context, "users:manage");
  const userId = parseId(id, "User");
  if (userId.equals(context.userId)) {
    throw new AppError("CONFLICT", "You cannot change your own role or access. Ask another admin.");
  }

  return withTransaction(async (session) => {
    // Two admins removing each other at once would leave the company without one.
    // Writing the company record makes such changes run one after the other, and the
    // second one then finds that its author is no longer an admin.
    await CompanyModel.updateOne({ _id: context.companyId }, { $inc: { staffRevision: 1 } }, { session });
    const actor = await UserModel.findOne(scoped(context, { _id: context.userId }), "role active", { session }).lean();
    if (!actor?.active) throw new AppError("UNAUTHENTICATED", "Your account is no longer active.");
    authorize(actor, "users:manage");

    const user = await UserModel.findOne(scoped(context, { _id: userId }), "active", { session }).lean();
    if (!user) throw notFound("User");

    // Ends existing sessions for good: reactivating the user must not revive them.
    const deactivating = user.active && changes.active === false;
    const updated = await UserModel.findOneAndUpdate(
      scoped(context, { _id: userId }),
      { $set: changes, ...(deactivating && { $inc: { sessionVersion: 1 } }) },
      { session, returnDocument: "after", projection: SUMMARY_FIELDS, runValidators: true },
    ).lean();
    if (!updated) throw notFound("User");
    return toSummary(updated);
  });
}

function toSummary(user: Omit<UserSummary, "id"> & { _id: Types.ObjectId }): UserSummary {
  return { id: user._id.toString(), name: user.name, email: user.email, role: user.role, active: user.active };
}
