import { authedHandler } from "@/server/http/authed-handler";
import { readJson } from "@/server/http/read-json";
import { readRequestKey } from "@/server/http/request-key";
import { updateDraft } from "@/server/modules/orders/drafts";
import { getOrder } from "@/server/modules/orders/queries";
import { updateDraftSchema } from "@/server/modules/orders/schema";

export const GET = authedHandler<{ id: string }>(async ({ context, params }) =>
  Response.json({ order: await getOrder(context, params.id) }),
);

export const PATCH = authedHandler<{ id: string }>(async ({ request, context, params }) => {
  const key = readRequestKey(request);
  return Response.json(await updateDraft(context, params.id, key, await readJson(request, updateDraftSchema)));
});
