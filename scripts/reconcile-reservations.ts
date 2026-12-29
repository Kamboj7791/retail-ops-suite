import { disconnectFromDatabase } from "@/server/db/connection";
import { ensureIndexes } from "@/server/db/ensure-indexes";
import { CompanyModel } from "@/server/db/models/company";
import { reconcileReservations } from "@/server/modules/orders/reconcile";

try {
  // The unique index on order movements must exist before any are written.
  await ensureIndexes();
  let short = 0;
  for (const { _id: companyId, name } of await CompanyModel.find().sort({ name: 1 }).lean()) {
    const report = await reconcileReservations({ companyId });
    console.log(`${name}: ${report.reserved.length} reserved, ${report.short.length} without enough stock`);
    for (const { number, message } of report.short) console.log(`  ${number}: ${message}`);
    short += report.short.length;
  }
  if (short > 0) console.log("Orders without enough stock are unchanged. Restock and run this again, or cancel them.");
} finally {
  await disconnectFromDatabase();
}
