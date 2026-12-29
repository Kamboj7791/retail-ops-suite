import "server-only";
import type { ClientSession } from "mongoose";
import type { RequestContext } from "@/server/auth/context";
import { authorize } from "@/server/auth/permissions";
import { runIdempotent } from "@/server/db/idempotency";
import { CompanyModel } from "@/server/db/models/company";
import { OrderModel } from "@/server/db/models/order";
import { notFound, parseId } from "@/server/db/object-id";
import { scoped } from "@/server/db/tenant-scope";
import { AppError } from "@/server/errors/app-error";
import { buildContent } from "./content";
import { mayWrite } from "./rules";
import type { OrderContent, UpdateDraftInput } from "./schema";

export type OrderChange = { id: string; number: string; version: number };

export async function createOrder(context: RequestContext, key: string, input: OrderContent): Promise<OrderChange> {
  authorize(context, "orders:write-own");
  return runIdempotent(context, { key, operation: "create-order", input }, async (session) => {
    const number = await nextOrderNumber(context, session);
    const content = await buildContent(context, number, input, session);
    const [order] = await OrderModel.create(
      [
        {
          ...content,
          companyId: context.companyId,
          number,
          createdBy: context.userId,
          timeline: [{ action: "CREATE", from: null, to: "DRAFT", userId: context.userId, at: new Date() }],
        },
      ],
      { session },
    );
    return { id: order!._id.toString(), number, version: order!.version };
  });
}

/** Replaces the contents of a draft, at today's prices. */
export async function updateDraft(
  context: RequestContext,
  id: string,
  key: string,
  { version, ...input }: UpdateDraftInput,
): Promise<OrderChange> {
  authorize(context, "orders:write-own");
  const filter = scoped(context, { _id: parseId(id, "Order") });

  return runIdempotent(context, { key, operation: "update-order", input: [id, version, input] }, async (session) => {
    const order = await OrderModel.findOne(filter, "number status version createdBy", { session }).lean();
    if (!order) throw notFound("Order");
    if (!mayWrite(context, order)) throw new AppError("FORBIDDEN", "Only the person who created this order can edit it.");
    if (order.status !== "DRAFT") throw new AppError("CONFLICT", "Only a draft can be edited.");
    if (order.version !== version) throw staleVersion();

    const content = await buildContent(context, order.number, input, session);
    await OrderModel.updateOne(
      { ...filter, status: "DRAFT", version },
      { $set: content, $inc: { version: 1 } },
      { session, runValidators: true },
    );
    return { id, number: order.number, version: version + 1 };
  });
}

export const staleVersion = () =>
  new AppError("CONFLICT", "This order has changed since you opened it. Check it again before you continue.");

/**
 * The next number of the company. The counter goes up in the same transaction as the new
 * order: two orders cannot get the same number, and a failed order does not use one up.
 */
async function nextOrderNumber(context: RequestContext, session: ClientSession): Promise<string> {
  const company = await CompanyModel.findOneAndUpdate(
    { _id: context.companyId },
    { $inc: { lastOrderNumber: 1 } },
    { session, returnDocument: "after", projection: "lastOrderNumber" },
  ).lean();
  if (!company) throw notFound("Company");
  return formatOrderNumber(company.lastOrderNumber);
}

export const formatOrderNumber = (count: number) => `SO-${String(count).padStart(6, "0")}`;
