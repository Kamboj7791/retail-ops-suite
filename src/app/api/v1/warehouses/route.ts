import { authedHandler } from "@/server/http/authed-handler";
import { readJson } from "@/server/http/read-json";
import { createWarehouseSchema } from "@/server/modules/warehouses/schema";
import { createWarehouse, listWarehouses } from "@/server/modules/warehouses/service";

export const GET = authedHandler(async ({ context }) => Response.json({ warehouses: await listWarehouses(context) }));

export const POST = authedHandler(async ({ request, context }) =>
  Response.json(await createWarehouse(context, await readJson(request, createWarehouseSchema)), { status: 201 }),
);
