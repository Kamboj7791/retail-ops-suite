import { hashPassword } from "@/server/auth/password";
import { CompanyModel } from "@/server/db/models/company";
import { UserModel } from "@/server/db/models/user";
import { scoped } from "@/server/db/tenant-scope";
import { COMPANIES } from "./companies";

/** Creates the demo companies and users, or restores them. It deletes nothing. */
export async function seedCompanies(password: string): Promise<void> {
  for (const { slug, name, users } of COMPANIES) {
    const company = await CompanyModel.findOneAndUpdate(
      { slug },
      { $set: { name } },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    ).lean();

    for (const { email, ...profile } of users) {
      await UserModel.updateOne(
        scoped({ companyId: company._id }, { email }),
        // The password may have changed, so sessions made with the old one must end.
        { $set: { ...profile, active: true, passwordHash: await hashPassword(password) }, $inc: { sessionVersion: 1 } },
        { upsert: true, runValidators: true },
      );
    }
  }
}
