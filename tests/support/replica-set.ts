import { MongoMemoryReplSet } from "mongodb-memory-server";
import { mongo } from "mongoose";
import type { TestProject } from "vitest/node";

declare module "vitest" {
  export interface ProvidedContext {
    mongoUri: string;
  }
}

/**
 * One real mongod replica set per run; each test file uses its own database.
 * Set TEST_MONGODB_URI to use an existing replica set, such as another version.
 */
export default async function setup(project: TestProject) {
  const existing = process.env.TEST_MONGODB_URI;
  if (existing) {
    await reportServer(existing);
    project.provide("mongoUri", existing);
    return;
  }

  const replicaSet = await MongoMemoryReplSet.create({
    replSet: { count: 1, storageEngine: "wiredTiger" },
  });
  const uri = replicaSet.getUri();
  await reportServer(uri);
  project.provide("mongoUri", uri);
  return () => replicaSet.stop();
}

/** Prints the server's own version, and refuses one that cannot run transactions. */
async function reportServer(uri: string) {
  const client = await mongo.MongoClient.connect(uri);
  try {
    const { version } = await client.db().command({ buildInfo: 1 });
    const { setName } = await client.db().command({ hello: 1 });
    if (!setName) throw new Error(`MongoDB ${version} is not a replica set, so transactions cannot be tested.`);
    process.stdout.write(`Testing against MongoDB ${version}, replica set "${setName}"\n`);
  } finally {
    await client.close();
  }
}
