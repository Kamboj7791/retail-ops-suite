import "server-only";
import { type Aggregate, type PipelineStage, type Query, type Schema, Types } from "mongoose";

/** The company every query must be limited to. Only `requireContext` creates one. */
export type TenantContext = { companyId: Types.ObjectId };

/** Adds the user's company to a filter. It is applied last, so it cannot be overridden. */
export function scoped<Filter extends object>(context: TenantContext, filter?: Filter) {
  return { ...filter, companyId: context.companyId } as Filter & { companyId: Types.ObjectId };
}

/** A programming error, never shown to users: the query was stopped before it ran. */
export class TenantScopeError extends Error {
  override readonly name = "TenantScopeError";
}

declare module "mongoose" {
  interface QueryOptions {
    /** Skips the company check. Only for signing in, before the company is known. */
    crossTenant?: "authentication";
  }
}

const QUERY_OPERATIONS = [
  "find",
  "findOne",
  "findOneAndUpdate",
  "findOneAndDelete",
  "findOneAndReplace",
  "updateOne",
  "updateMany",
  "replaceOne",
  "deleteOne",
  "deleteMany",
  "countDocuments",
  "distinct",
] as const;

/** Stages that read or write other collections without a filter we can check. */
const FORBIDDEN_STAGES = ["$unionWith", "$graphLookup", "$out", "$merge"];

/**
 * Schema plugin for company-owned collections. It adds a required `companyId`
 * and refuses any query, aggregation or bulk write that is not limited to one
 * company. `scoped()` is the way to satisfy it; this catches forgetting to.
 */
export function tenantScope(schema: Schema) {
  schema.add({ companyId: { type: "ObjectId", ref: "Company", required: true, immutable: true } });

  schema.pre([...QUERY_OPERATIONS], { query: true, document: false }, function (this: Query<unknown, unknown>) {
    if (this.getOptions().crossTenant === "authentication") return;
    requireCompany(this.getFilter(), `${this.model.modelName} query`);
  });

  schema.pre("estimatedDocumentCount", () => {
    throw new TenantScopeError("estimatedDocumentCount counts every company; use countDocuments.");
  });

  schema.pre("aggregate", function (this: Aggregate<unknown>) {
    requireScopedPipeline(this.pipeline(), "Aggregation");
  });

  schema.pre("bulkWrite", function (operations: unknown) {
    for (const operation of operations as Record<string, { filter?: unknown; document?: unknown }>[]) {
      const [kind, body] = Object.entries(operation)[0] ?? [];
      requireCompany(kind === "insertOne" ? body?.document : body?.filter, `bulkWrite ${kind}`);
    }
  });
}

function requireScopedPipeline(pipeline: PipelineStage[], where: string) {
  const [first] = pipeline;
  requireCompany(first && "$match" in first ? first.$match : undefined, `${where} must start with a $match and`);
  checkJoins(pipeline);
}

/** Joined collections need their own company filter: ids alone are not proof of ownership. */
function checkJoins(pipeline: PipelineStage[]) {
  for (const stage of pipeline) {
    const [name, body] = Object.entries(stage)[0] ?? [];
    if (!name) continue;
    if (FORBIDDEN_STAGES.includes(name)) throw new TenantScopeError(`${name} is not allowed on company data.`);
    if (name === "$lookup") requireScopedPipeline(body.pipeline ?? [], "$lookup pipeline");
    if (name === "$facet") (Object.values(body) as PipelineStage[][]).forEach(checkJoins);
  }
}

function requireCompany(filter: unknown, where: string) {
  const companyId = (filter as { companyId?: unknown } | undefined)?.companyId;
  // An ObjectId instance only: operators such as { $ne: null } would match every company.
  if (!(companyId instanceof Types.ObjectId)) {
    throw new TenantScopeError(`${where} is missing a companyId.`);
  }
}
