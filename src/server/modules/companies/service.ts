import "server-only";
import { CompanyModel } from "@/server/db/models/company";
import type { TenantContext } from "@/server/db/tenant-scope";
import { notFound } from "@/server/db/object-id";

export async function getOwnCompany(context: TenantContext): Promise<{ name: string }> {
  const company = await CompanyModel.findById(context.companyId, "name").lean();
  if (!company) throw notFound("Company");
  return { name: company.name };
}
