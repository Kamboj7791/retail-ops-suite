import { z } from "zod";
import { disconnectFromDatabase } from "@/server/db/connection";
import { ensureIndexes } from "@/server/db/ensure-indexes";
import { COMPANIES } from "./companies";
import { seedCompanies } from "./seed-companies";
import { seedInventory } from "./seed-inventory";
import { seedOrders } from "./seed-orders";

const password = z
  .string({ error: "Set SEED_PASSWORD: the password every demo account will get." })
  .min(12, "SEED_PASSWORD must have at least 12 characters.")
  .max(128)
  .safeParse(process.env.SEED_PASSWORD || undefined);

if (!password.success) {
  console.error(password.error.issues[0]?.message);
  process.exit(1);
}

try {
  await ensureIndexes();
  await seedCompanies(password.data);
  for (const { name, users } of COMPANIES) {
    console.log(`${name}\n${users.map(({ email, role }) => `  ${role.padEnd(10)} ${email}`).join("\n")}`);
  }
  console.log((await seedInventory()).join("\n"));
  console.log((await seedOrders()).join("\n"));
} finally {
  await disconnectFromDatabase();
}
