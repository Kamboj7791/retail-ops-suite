import { ALL_PERMISSIONS, can } from "@/server/auth/permissions";
import { authedHandler } from "@/server/http/authed-handler";
import { getOwnCompany } from "@/server/modules/companies/service";

export const GET = authedHandler(async ({ context }) => {
  const company = await getOwnCompany(context);
  return Response.json({
    name: context.name,
    role: context.role,
    company: company.name,
    permissions: ALL_PERMISSIONS.filter((permission) => can(context.role, permission)),
  });
});
