import { authedHandler } from "@/server/http/authed-handler";
import { readQuery } from "@/server/http/read-query";
import { dashboardSchema } from "@/server/modules/dashboard/schema";
import { getDashboard } from "@/server/modules/dashboard/service";

export const GET = authedHandler(async ({ request, context }) =>
  Response.json(await getDashboard(context, readQuery(request, dashboardSchema).days)),
);
