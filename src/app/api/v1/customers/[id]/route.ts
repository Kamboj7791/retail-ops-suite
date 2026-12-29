import { authedHandler } from "@/server/http/authed-handler";
import { readJson } from "@/server/http/read-json";
import { updateCustomerSchema } from "@/server/modules/customers/schema";
import { getCustomer, updateCustomer } from "@/server/modules/customers/service";

export const GET = authedHandler<{ id: string }>(async ({ context, params }) =>
  Response.json({ customer: await getCustomer(context, params.id) }),
);

export const PATCH = authedHandler<{ id: string }>(async ({ request, context, params }) =>
  Response.json(await updateCustomer(context, params.id, await readJson(request, updateCustomerSchema))),
);
