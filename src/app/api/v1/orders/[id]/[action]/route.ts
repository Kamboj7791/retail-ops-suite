import { ORDER_ACTIONS } from "@/lib/orders";
import { notFound } from "@/server/db/object-id";
import { authedHandler } from "@/server/http/authed-handler";
import { readJson } from "@/server/http/read-json";
import { readRequestKey } from "@/server/http/request-key";
import { changeStatus } from "@/server/modules/orders/change-status";
import { ACTION_SCHEMAS } from "@/server/modules/orders/schema";

/** POST /orders/:id/submit, withdraw, approve, reject, report, pack, dispatch, deliver or cancel. */
export const POST = authedHandler<{ id: string; action: string }>(async ({ request, context, params }) => {
  const action = ORDER_ACTIONS.find((name) => name.toLowerCase() === params.action);
  if (!action) throw notFound("Action");
  const key = readRequestKey(request);
  const input = await readJson(request, ACTION_SCHEMAS[action]);
  return Response.json(await changeStatus(context, params.id, action, key, input));
});
