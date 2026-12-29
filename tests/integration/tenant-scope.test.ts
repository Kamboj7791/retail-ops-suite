import mongoose, { type Model, type PipelineStage, Schema, Types } from "mongoose";
import { beforeEach, describe, expect, it } from "vitest";
import { scoped, tenantScope, TenantScopeError } from "@/server/db/tenant-scope";
import { setupTestDatabase } from "../support/test-database";

type Item = { companyId: Types.ObjectId; name: string; ownerId?: Types.ObjectId };

const schema = new Schema<Item>({ name: String, ownerId: { type: "ObjectId", ref: "ScopedItem" } }, { strict: "throw" });
schema.plugin(tenantScope);
const Items: Model<Item> = mongoose.model<Item>("ScopedItem", schema);

setupTestDatabase();

const own = { companyId: new Types.ObjectId() };
const other = { companyId: new Types.ObjectId() };
let otherId: Types.ObjectId;

beforeEach(async () => {
  await Items.deleteMany(scoped(own));
  await Items.deleteMany(scoped(other));
  await Items.create({ ...own, name: "ours" });
  otherId = (await Items.create({ ...other, name: "theirs" }))._id;
});

const theirs = () => Items.findOne(scoped(other)).lean();

describe("queries without a company are refused before they run", () => {
  const unscoped: [string, () => PromiseLike<unknown>][] = [
    ["find", () => Items.find({})],
    ["findOne", () => Items.findOne({ name: "theirs" })],
    ["findById", () => Items.findById(otherId)],
    ["exists", () => Items.exists({ name: "theirs" })],
    ["countDocuments", () => Items.countDocuments()],
    ["estimatedDocumentCount", () => Items.estimatedDocumentCount()],
    ["distinct", () => Items.distinct("name")],
    ["updateOne", () => Items.updateOne({ _id: otherId }, { name: "x" })],
    ["updateMany", () => Items.updateMany({}, { name: "x" })],
    ["findOneAndUpdate", () => Items.findOneAndUpdate({ _id: otherId }, { name: "x" })],
    ["findByIdAndUpdate", () => Items.findByIdAndUpdate(otherId, { name: "x" })],
    ["replaceOne", () => Items.replaceOne({ _id: otherId }, { ...other, name: "x" })],
    ["findOneAndReplace", () => Items.findOneAndReplace({ _id: otherId }, { ...other, name: "x" })],
    ["deleteOne", () => Items.deleteOne({ _id: otherId })],
    ["deleteMany", () => Items.deleteMany({})],
    ["findOneAndDelete", () => Items.findOneAndDelete({ _id: otherId })],
    ["bulkWrite update", () => Items.bulkWrite([{ updateOne: { filter: { _id: otherId }, update: { name: "x" } } }])],
    ["bulkWrite delete", () => Items.bulkWrite([{ deleteMany: { filter: {} } }])],
    ["populate", () => Items.findOne(scoped(own)).then((item) => item!.set("ownerId", otherId).populate("ownerId"))],
  ];

  it.each(unscoped)("%s", async (_name, run) => {
    await expect((async () => run())()).rejects.toBeInstanceOf(TenantScopeError);
    expect((await theirs())?.name).toBe("theirs");
  });

  it.each([{ $ne: null }, { $exists: true }, { $in: [own.companyId, other.companyId] }, undefined, null])(
    "a companyId of %j",
    async (companyId) => {
      await expect(Items.find({ companyId } as never)).rejects.toBeInstanceOf(TenantScopeError);
    },
  );

  it("saving without a company", async () => {
    await expect(Items.create({ name: "orphan" })).rejects.toThrow(/companyId/);
    await expect(Items.insertMany([{ name: "orphan" }])).rejects.toThrow(/companyId/);
  });
});

describe("aggregations", () => {
  const lookup = (pipeline?: PipelineStage[]) =>
    ({ $lookup: { from: Items.collection.name, as: "joined", ...(pipeline && { pipeline }) } }) as PipelineStage;

  const refused: [string, PipelineStage[]][] = [
    ["no $match", [{ $group: { _id: null, total: { $sum: 1 } } }]],
    ["$match after another stage", [{ $sort: { name: 1 } }, { $match: own }]],
    ["$match without a company", [{ $match: { name: "theirs" } }]],
    ["a join without a pipeline", [{ $match: own }, lookup()]],
    ["a join without a company", [{ $match: own }, lookup([{ $match: { name: "theirs" } }])]],
    ["a join hidden in $facet", [{ $match: own }, { $facet: { a: [lookup() as never] } }]],
    ["a join hidden in a join", [{ $match: own }, lookup([{ $match: own }, lookup()])]],
    ["$unionWith", [{ $match: own }, { $unionWith: Items.collection.name }]],
    ["$out", [{ $match: own }, { $out: "stolen" }]],
  ];

  it.each(refused)("refuses %s", async (_name, pipeline) => {
    await expect(Items.aggregate(pipeline)).rejects.toBeInstanceOf(TenantScopeError);
  });

  it("allows scoped aggregations and joins, which see only one company", async () => {
    const [result] = await Items.aggregate([{ $match: own }, lookup([{ $match: scoped(own) }])]);
    expect(result.joined.map((item: Item) => item.name)).toEqual(["ours"]);
  });
});

describe("scoped()", () => {
  it("wins over a company supplied in the filter", async () => {
    const found = await Items.find(scoped(own, { companyId: other.companyId })).lean();
    expect(found.map((item) => item.name)).toEqual(["ours"]);
  });

  it("does not find another company's record by id", async () => {
    expect(await Items.findOne(scoped(own, { _id: otherId }))).toBeNull();
    expect((await Items.updateOne(scoped(own, { _id: otherId }), { name: "x" })).matchedCount).toBe(0);
    expect((await Items.deleteOne(scoped(own, { _id: otherId }))).deletedCount).toBe(0);
  });

  it("cannot be used to move a record to another company", async () => {
    await Items.updateOne(scoped(own), { $set: { companyId: other.companyId } }).catch(() => {});
    expect(await Items.countDocuments(scoped(own))).toBe(1);
    expect(await Items.countDocuments(scoped(other))).toBe(1);
  });
});
