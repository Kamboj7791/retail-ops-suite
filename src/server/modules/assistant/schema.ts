import { z } from "zod";
import { MAX_HISTORY, MAX_QUESTION_LENGTH } from "@/lib/assistant";

/**
 * The conversation as the browser remembers it. Someone could make up earlier answers, but
 * gains nothing: what the assistant can read depends on the signed-in user only.
 */
export const askSchema = z.strictObject({
  messages: z
    .array(
      z.discriminatedUnion("role", [
        z.strictObject({
          role: z.literal("user"),
          content: z
            .string()
            .trim()
            .min(1, "Type a question.")
            .max(MAX_QUESTION_LENGTH, `Use at most ${MAX_QUESTION_LENGTH} characters.`),
        }),
        z.strictObject({ role: z.literal("assistant"), content: z.string().max(10_000) }),
      ]),
    )
    .min(1)
    .max(MAX_HISTORY)
    .refine((messages) => messages.at(-1)?.role === "user", "The last message must be a question."),
});

export type AskInput = z.infer<typeof askSchema>;
