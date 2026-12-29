import { z } from "zod";
import { SALES_PERIODS } from "@/lib/orders";

export const dashboardSchema = z.strictObject({
  /** How many days the sales figures cover. */
  days: z.coerce.number().pipe(z.literal(SALES_PERIODS)).default(30),
});
