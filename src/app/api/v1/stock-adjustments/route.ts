import { authedHandler } from "@/server/http/authed-handler";
import { readJson } from "@/server/http/read-json";
import { adjustStock } from "@/server/modules/inventory/adjust-stock";
import { adjustStockSchema, idempotencyKeySchema } from "@/server/modules/inventory/schema";

export const POST = authedHandler(async ({ request, context }) => {
  const key = idempotencyKeySchema.parse(request.headers.get("idempotency-key") ?? undefined);
  const input = await readJson(request, adjustStockSchema);
  return Response.json({ adjustment: await adjustStock(context, key, input) });
});
