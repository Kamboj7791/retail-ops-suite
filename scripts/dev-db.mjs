// Runs a local single-node replica set, so transactions work without installing
// MongoDB. Data persists in .data/mongodb between runs.
import { mkdir } from "node:fs/promises";
import { MongoMemoryReplSet } from "mongodb-memory-server";

const dbPath = ".data/mongodb";
await mkdir(dbPath, { recursive: true });

const replicaSet = await MongoMemoryReplSet.create({
  replSet: { name: "rs0", count: 1, storageEngine: "wiredTiger" },
  instanceOpts: [{ port: 27018, dbPath, storageEngine: "wiredTiger" }],
});

console.log(`MongoDB ready: ${replicaSet.getUri("godown")}\nPress Ctrl+C to stop.`);

for (const signal of ["SIGINT", "SIGTERM"]) {
  process.once(signal, async () => {
    await replicaSet.stop({ doCleanup: false });
    process.exit(0);
  });
}
