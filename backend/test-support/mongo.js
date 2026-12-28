import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import mongoose from "mongoose";

export async function startMongo(t, replica = false) {
  const dir = await mkdtemp(join(tmpdir(), "veyra-test-"));
  const args = ["--dbpath", dir, "--port", "0", "--bind_ip", "127.0.0.1"];
  if (replica) args.push("--replSet", "privateTest");
  const server = spawn(process.env.MONGOD_PATH, args,
    { windowsHide: true });
  const closed = once(server, "close");
  t.after(async () => {
    await mongoose.disconnect();
    server.kill();
    await closed;
    await rm(dir, { recursive: true, force: true, maxRetries: 3 });
  });
  const lines = createInterface({ input: server.stdout });
  for await (const line of lines) {
    if (!line.includes("Waiting for connections")) continue;
    const port = JSON.parse(line).attr.port;
    const host = "127.0.0.1:" + port;
    const uri = "mongodb://" + host + "/veyra_test";
    if (!replica) return uri;
    const client = await mongoose.mongo.MongoClient.connect(uri + "?directConnection=true");
    try {
      await client.db("admin").command({ replSetInitiate: { _id: "privateTest", members: [{ _id: 0, host }] } });
    } finally {
      await client.close();
    }
    return uri + "?replicaSet=privateTest";
  }
  throw new Error("Temporary mongod did not start");
}
