import { hashPassword } from "@/server/auth/password";
import { CompanyModel } from "@/server/db/models/company";
import { UserModel } from "@/server/db/models/user";
import { scoped } from "@/server/db/tenant-scope";
import { withTransaction } from "@/server/db/transaction";
import { COMPANIES } from "./companies";

/** Creates the demo companies and users, or restores them. It deletes nothing. */
export async function seedCompanies(password: string): Promise<void> {
  for (const { slug, name, users } of COMPANIES) {
    const company = await CompanyModel.findOneAndUpdate(
      { slug },
      { $set: { name } },
      { upsert: true, returnDocument: "after", setDefaultsOnInsert: true },
    ).lean();

    // Hashing is slow on purpose, so it happens before the transaction.
    const accounts: { email: string; profile: object }[] = [];
    for (const { email, ...profile } of users) {
      accounts.push({ email, profile: { ...profile, active: true, passwordHash: await hashPassword(password) } });
    }

    await withTransaction(async (session) => {
      // Makes two seeds running at once take turns, instead of both creating the same user.
      await CompanyModel.updateOne({ _id: company._id }, { $inc: { staffRevision: 1 } }, { session });
      for (const { email, profile } of accounts) {
        await UserModel.updateOne(
          scoped({ companyId: company._id }, { email }),
          // The password may have changed, so sessions made with the old one must end.
          { $set: profile, $inc: { sessionVersion: 1 } },
          { upsert: true, runValidators: true, session },
        );
      }
    });
  }
}
