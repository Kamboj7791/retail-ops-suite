import { authedHandler } from "@/server/http/authed-handler";
import { readJson } from "@/server/http/read-json";
import { updateUserSchema } from "@/server/modules/users/schema";
import { updateUser } from "@/server/modules/users/service";

export const PATCH = authedHandler<{ id: string }>(async ({ request, context, params }) => {
  const changes = await readJson(request, updateUserSchema);
  return Response.json({ user: await updateUser(context, params.id, changes) });
});
