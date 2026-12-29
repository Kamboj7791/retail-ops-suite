import { authedHandler } from "@/server/http/authed-handler";
import { listUsers } from "@/server/modules/users/service";

export const GET = authedHandler(async ({ context }) => Response.json({ users: await listUsers(context) }));
