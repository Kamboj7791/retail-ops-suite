import "server-only";
import mongoose, { type Model, Schema, type Types } from "mongoose";
import { appendOnly } from "../append-only";
import { tenantScope } from "../tenant-scope";

export const AI_OUTCOMES = ["ANSWERED", "FAILED", "STOPPED"] as const;

/** One question to the assistant and what it cost. The question itself is not stored. */
export type AiUsage = {
  companyId: Types.ObjectId;
  userId: Types.ObjectId;
  outcome: (typeof AI_OUTCOMES)[number];
  /** The model that answered, which can be a fallback. Empty if none did. */
  model: string;
  /** Requests to OpenRouter for this question: one, plus one after each round of tools. */
  requests: number;
  tools: string[];
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
  durationMs: number;
  createdAt: Date;
};

const count = { type: Number, required: true, min: 0 };

const aiUsageSchema = new Schema<AiUsage>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },
    outcome: { type: String, enum: AI_OUTCOMES, required: true },
    model: { type: String, default: "" },
    requests: count,
    tools: { type: [String], default: [] },
    promptTokens: count,
    completionTokens: count,
    totalTokens: count,
    durationMs: count,
    createdAt: { type: Date, required: true, default: Date.now },
  },
  { versionKey: false, strict: "throw" },
);

aiUsageSchema.plugin(tenantScope);
aiUsageSchema.plugin(appendOnly);
aiUsageSchema.index({ companyId: 1, createdAt: -1 });

export const AiUsageModel =
  (mongoose.models.AiUsage as Model<AiUsage>) ?? mongoose.model<AiUsage>("AiUsage", aiUsageSchema, "aiusagelogs");
