import "server-only";
import type { Types } from "mongoose";
import type { CustomerStatus } from "@/lib/customers";
import { PAGE_SIZE } from "@/lib/inventory";
import type { RequestContext } from "@/server/auth/context";
import { authorize } from "@/server/auth/permissions";
import { onDuplicate } from "@/server/db/duplicate-key";
import { type Customer, CustomerModel } from "@/server/db/models/customer";
import { notFound, parseId } from "@/server/db/object-id";
import { scoped } from "@/server/db/tenant-scope";
import { withTransaction } from "@/server/db/transaction";
import { buildSearchKeys, searchFilter } from "../search";
import type { CreateCustomerInput, ListCustomersQuery, UpdateCustomerInput } from "./schema";

export type CustomerSummary = {
  id: string;
  code: string;
  name: string;
  email: string;
  phone: string;
  city: string;
  status: CustomerStatus;
};

export type CustomerDetail = CustomerSummary & Pick<Customer, "billingAddress" | "shippingAddress">;
export type CustomerPage = { customers: CustomerSummary[]; total: number; page: number; pageCount: number };

const SORT_FIELDS = { name: "name", code: "code", city: "shippingAddress.city", created: "createdAt" } as const;

export async function listCustomers(context: RequestContext, query: ListCustomersQuery): Promise<CustomerPage> {
  authorize(context, "customers:manage");
  const filter = scoped(context, {
    ...(query.status !== "ALL" && { status: query.status }),
    ...searchFilter(query.q),
  });
  const direction = query.dir === "asc" ? 1 : -1;
  const [rows, total] = await Promise.all([
    CustomerModel.find(filter)
      .sort({ [SORT_FIELDS[query.sort]]: direction, _id: direction })
      .skip((query.page - 1) * PAGE_SIZE)
      .limit(PAGE_SIZE)
      .lean(),
    CustomerModel.countDocuments(filter),
  ]);
  return {
    customers: rows.map(toSummary),
    total,
    page: query.page,
    pageCount: Math.max(1, Math.ceil(total / PAGE_SIZE)),
  };
}

export async function getCustomer(context: RequestContext, id: string): Promise<CustomerDetail> {
  authorize(context, "customers:manage");
  const customer = await CustomerModel.findOne(scoped(context, { _id: parseId(id, "Customer") })).lean();
  if (!customer) throw notFound("Customer");
  const { billingAddress, shippingAddress } = customer;
  return { ...toSummary(customer), billingAddress, shippingAddress };
}

export async function createCustomer(context: RequestContext, input: CreateCustomerInput): Promise<{ id: string }> {
  authorize(context, "customers:manage");
  const customer = await new CustomerModel({
    ...input,
    companyId: context.companyId,
    searchKeys: searchKeysOf(input),
  })
    .save()
    .catch(onDuplicate(`Another customer already uses the code ${input.code}.`));
  return { id: customer._id.toString() };
}

/** Also archives and restores, through `status`. Submitted orders keep their own copy. */
export async function updateCustomer(
  context: RequestContext,
  id: string,
  changes: UpdateCustomerInput,
): Promise<{ id: string }> {
  authorize(context, "customers:manage");
  const filter = scoped(context, { _id: parseId(id, "Customer") });

  await withTransaction(async (session) => {
    // The search keys depend on several fields, and a change may bring only some of them.
    const customer = await CustomerModel.findOne(filter, null, { session }).lean();
    if (!customer) throw notFound("Customer");
    const searchKeys = searchKeysOf({ ...customer, ...changes });
    await CustomerModel.updateOne(filter, { $set: { ...changes, searchKeys } }, { session, runValidators: true });
  }).catch(onDuplicate(`Another customer already uses the code ${changes.code}.`));

  return { id };
}

const searchKeysOf = ({ name, code, email, phone, shippingAddress }: CreateCustomerInput) =>
  // The phone number without "+91", which is how people type it.
  buildSearchKeys(name, code, email, phone.slice(3), shippingAddress.city);

function toSummary(row: Customer & { _id: Types.ObjectId }): CustomerSummary {
  const { code, name, email, phone, status, shippingAddress } = row;
  return { id: row._id.toString(), code, name, email, phone, city: shippingAddress.city, status };
}
