import { authedHandler } from "@/server/http/authed-handler";
import { readQuery } from "@/server/http/read-query";
import { listMovements } from "@/server/modules/inventory/movements";
import { listMovementsSchema } from "@/server/modules/inventory/schema";

export const GET = authedHandler(async ({ request, context }) =>
  Response.json(await listMovements(context, readQuery(request, listMovementsSchema))),
);
