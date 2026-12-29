import { authedHandler } from "@/server/http/authed-handler";
import { readJson } from "@/server/http/read-json";
import { updateWarehouseSchema } from "@/server/modules/warehouses/schema";
import { updateWarehouse } from "@/server/modules/warehouses/service";

export const PATCH = authedHandler<{ id: string }>(async ({ request, context, params }) =>
  Response.json(await updateWarehouse(context, params.id, await readJson(request, updateWarehouseSchema))),
);
