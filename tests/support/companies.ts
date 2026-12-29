import { Types } from "mongoose";
import type { RequestContext } from "@/server/auth/context";
import { hashPassword } from "@/server/auth/password";
import type { Role } from "@/server/auth/permissions";
import { CompanyModel } from "@/server/db/models/company";
import { UserModel } from "@/server/db/models/user";

export const PASSWORD = "correct horse battery";
let passwordHash: Promise<string> | undefined;

/** Creates a company with one user per role; emails are `role@slug.example`. */
export async function createCompany(slug: string) {
  // Cheap on purpose. Stored hashes carry their cost, so sign-in works as usual.
  passwordHash ??= hashPassword(PASSWORD, { N: 1024, r: 8, p: 1 });
  const company = await CompanyModel.create({ slug, name: `Company ${slug}` });
  const create = async (role: Role): Promise<RequestContext & { email: string }> => {
    const email = `${role.toLowerCase()}@${slug}.example`;
    const name = `${role} ${slug}`;
    const user = await UserModel.create({
      companyId: company._id,
      name,
      email,
      role,
      passwordHash: await passwordHash,
    });
    return { userId: new Types.ObjectId(user._id), companyId: company._id, name, role, email };
  };
  return { id: company._id, admin: await create("ADMIN"), sales: await create("SALES"), warehouse: await create("WAREHOUSE") };
}
