import { connectToDatabase } from "@/server/db/connection";
import { apiHandler } from "@/server/http/api-handler";

// Never prerender: the answer must reflect the database right now.
export const dynamic = "force-dynamic";

export const GET = apiHandler(async () => {
  const { connection } = await connectToDatabase();
  await connection.db?.command({ ping: 1 });
  return Response.json({ status: "ok" });
});
