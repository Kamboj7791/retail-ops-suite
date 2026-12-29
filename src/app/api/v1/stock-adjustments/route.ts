import { authedHandler } from "@/server/http/authed-handler";
import { readJson } from "@/server/http/read-json";
import { readRequestKey } from "@/server/http/request-key";
import { adjustStock } from "@/server/modules/inventory/adjust-stock";
import { adjustStockSchema } from "@/server/modules/inventory/schema";

export const POST = authedHandler(async ({ request, context }) => {
  const key = readRequestKey(request);
  const input = await readJson(request, adjustStockSchema);
  return Response.json({ adjustment: await adjustStock(context, key, input) });
});
