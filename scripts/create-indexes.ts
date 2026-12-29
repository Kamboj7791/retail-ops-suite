import { disconnectFromDatabase } from "@/server/db/connection";
import { ensureIndexes } from "@/server/db/ensure-indexes";

try {
  await ensureIndexes();
  console.log("Collections and indexes are up to date.");
} finally {
  await disconnectFromDatabase();
}
