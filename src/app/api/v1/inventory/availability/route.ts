import { authedHandler } from "@/server/http/authed-handler";
import { readQuery } from "@/server/http/read-query";
import { getAvailability } from "@/server/modules/orders/queries";
import { availabilitySchema } from "@/server/modules/orders/schema";

export const GET = authedHandler(async ({ request, context }) => {
  const { warehouse, products } = readQuery(request, availabilitySchema);
  return Response.json({ available: await getAvailability(context, warehouse, products) });
});
