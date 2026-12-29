import { z } from "zod";
import { ROLES } from "@/server/auth/permissions";

export const updateUserSchema = z
  .strictObject({ role: z.enum(ROLES).optional(), active: z.boolean().optional() })
  .refine((changes) => Object.keys(changes).length > 0, "Nothing to change.");

export type UpdateUserInput = z.infer<typeof updateUserSchema>;
