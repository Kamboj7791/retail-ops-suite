import { authedHandler } from "@/server/http/authed-handler";
import { readJson } from "@/server/http/read-json";
import { readQuery } from "@/server/http/read-query";
import { createCustomerSchema, listCustomersSchema } from "@/server/modules/customers/schema";
import { createCustomer, listCustomers } from "@/server/modules/customers/service";

export const GET = authedHandler(async ({ request, context }) =>
  Response.json(await listCustomers(context, readQuery(request, listCustomersSchema))),
);

export const POST = authedHandler(async ({ request, context }) =>
  Response.json(await createCustomer(context, await readJson(request, createCustomerSchema)), { status: 201 }),
);
