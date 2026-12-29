import { authedHandler } from "@/server/http/authed-handler";
import { readJson } from "@/server/http/read-json";
import { readQuery } from "@/server/http/read-query";
import { readRequestKey } from "@/server/http/request-key";
import { createOrder } from "@/server/modules/orders/drafts";
import { listOrders } from "@/server/modules/orders/queries";
import { listOrdersSchema, orderContentSchema } from "@/server/modules/orders/schema";

export const GET = authedHandler(async ({ request, context }) =>
  Response.json(await listOrders(context, readQuery(request, listOrdersSchema))),
);

export const POST = authedHandler(async ({ request, context }) => {
  const key = readRequestKey(request);
  return Response.json(await createOrder(context, key, await readJson(request, orderContentSchema)), { status: 201 });
});
