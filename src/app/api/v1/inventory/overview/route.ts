import { authedHandler } from "@/server/http/authed-handler";
import { getInventoryOverview } from "@/server/modules/inventory/overview";

export const GET = authedHandler(async ({ context }) => Response.json(await getInventoryOverview(context)));
