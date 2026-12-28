import test from "node:test";
import assert from "node:assert/strict";
import { spawn, execFile } from "node:child_process";
import { once } from "node:events";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createInterface } from "node:readline";
import { promisify } from "node:util";
import mongoose from "mongoose";
import { generateVeyraId, normalizeVeyraId, withUniqueVeyraId } from "../src/lib/veyraId.js";
import { provisionUser } from "../src/lib/provisionUser.js";
import User from "../src/models/user.model.js";
import Relationship, { canonicalPair, canMessage } from "../src/models/relationship.model.js";

test("codes use the exact alphabet and accept only case and outer whitespace changes", () => {
  for (let i = 0; i < 500; i++) {
    const code = generateVeyraId();
    assert.match(code, /^VY(?:-[0123456789ABCDEFGHJKMNPQRSTVWXYZ]{4}){3}$/);
    assert.equal(normalizeVeyraId(" " + code.toLowerCase() + "\n"), code);
  }
  for (const bad of [null, {}, "VY-1234-5678-90IO", "VY-1234-5678-90LU", "VY123456789012",
    "VY-1234-5678-90ß", "VY-1234-5678-901", "VY-1234-5678-9012X"]) {
    assert.equal(normalizeVeyraId(bad), null);
  }
});

test("simulated collisions retry only the code index and stop after five attempts", async () => {
  let calls = 0;
  const collision = { code: 11000, keyPattern: { veyraId: 1 } };
  await assert.rejects(withUniqueVeyraId(() => {
    calls++;
    throw collision;
  }), /retry limit/);
  assert.equal(calls, 5);
  const other = { code: 11000, keyPattern: { email: 1 } };
  await assert.rejects(withUniqueVeyraId(() => { throw other; }), error => error === other);
});

test("canonical pairs reject self, bad identifiers and unrelated block flags", async () => {
  const [a, b, c] = Array.from({ length: 3 }, () => new mongoose.Types.ObjectId());
  assert.deepEqual(canonicalPair(a, b), canonicalPair(String(b), String(a)));
  assert.throws(() => canonicalPair(a, { $ne: b }));
  await assert.rejects(new Relationship({ memberA: a, memberB: a }).validate(), /distinct/);
  await assert.rejects(new Relationship({ ...canonicalPair(a, b), blockedBy: [c] }).validate());
});

async function startMongo(t) {
  const dir = await mkdtemp(join(tmpdir(), "veyra-test-"));
  const server = spawn(process.env.MONGOD_PATH, ["--dbpath", dir, "--port", "0", "--bind_ip", "127.0.0.1"],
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
    return `mongodb://127.0.0.1:${port}/veyra_test`;
  }
  throw new Error("Temporary mongod did not start");
}

test("isolated MongoDB", { skip: !process.env.MONGOD_PATH, timeout: 60000 }, async t => {
  const uri = await startMongo(t);
  await mongoose.connect(uri, { autoIndex: false, autoCreate: false });
  const users = User.collection;
  const profile = { email: "a@example.test", fullName: "A" };
  const migrate = mode => promisify(execFile)(process.execPath, ["scripts/migrateConnections.js", mode],
    { env: { ...process.env, VEYRA_MIGRATION_URI: uri } });

  await t.test("invalid and duplicate IDs stop apply without exposing or replacing them", async () => {
    const code = generateVeyraId();
    const fixtures = [{ veyraId: code }, { veyraId: code }, { veyraId: "malformed" }];
    await users.insertMany(fixtures);
    const indexes = await users.indexes();
    await assert.rejects(migrate("--apply"), error => {
      const counts = JSON.parse(error.stdout);
      assert.equal(counts.invalidIds, 1);
      assert.equal(counts.duplicateGroups, 1);
      assert.ok(!(error.stdout + error.stderr).includes(code));
      return error.code === 1;
    });
    assert.deepEqual(await users.find().toArray(), fixtures);
    assert.deepEqual(await users.indexes(), indexes);
    await users.deleteMany({ _id: { $in: fixtures.map(user => user._id) } });
  });

  await t.test("dry run is read-only, apply preserves history and opt-outs, rerun is stable", async () => {
    await users.insertMany([
      { clerkId: "a", ...profile, allowConnectionRequests: false },
      { clerkId: "b", email: "b@example.test", fullName: "B", veyraId: null },
      { clerkId: "c", email: "c@example.test", fullName: "C", veyraId: generateVeyraId() },
    ]);
    const read = () => users.find().sort({ clerkId: 1 }).toArray();
    const before = await read();
    const messages = mongoose.connection.db.collection("messages");
    const history = { senderId: before[0]._id, receiverId: before[1]._id, text: "hello", deletedFor: [before[1]._id] };
    await messages.insertOne(history);
    const indexes = await users.indexes();
    const dry = await migrate("--dry-run");
    assert.equal(JSON.parse(dry.stdout).missingIds, 2);
    assert.deepEqual(await read(), before);
    assert.deepEqual(await users.indexes(), indexes);
    await migrate("--apply");
    const after = await read();
    for (const [index, user] of after.entries()) {
      assert.ok(normalizeVeyraId(user.veyraId));
      assert.deepEqual(user, { ...before[index], veyraId: before[index].veyraId ?? user.veyraId,
        allowConnectionRequests: index !== 0 });
    }
    await migrate("--apply");
    assert.deepEqual(await read(), after);
    assert.deepEqual(await messages.findOne(), history);
    assert.equal(await Relationship.countDocuments(), 0);
  });

  await t.test("Clerk fallback and webhook races return one identity and preserve codes", async () => {
    const legacy = { clerkId: "legacy", email: "legacy@example.test", fullName: "Legacy", allowConnectionRequests: false };
    await users.insertOne(legacy);
    await Promise.all(Array.from({ length: 8 }, () => provisionUser("legacy", { loadProfile: assert.fail })));
    const migrated = await users.findOne({ _id: legacy._id });
    assert.ok(normalizeVeyraId(migrated.veyraId));
    await provisionUser("legacy", { profile: { fullName: "Renamed" } });
    const renamed = await users.findOne({ _id: legacy._id });
    assert.equal(renamed.veyraId, migrated.veyraId);
    assert.equal(renamed.allowConnectionRequests, false);
    const fields = { email: "d@example.test", fullName: "D" };
    const results = await Promise.all(Array.from({ length: 12 }, (_, i) =>
      provisionUser("d", i % 2 ? { profile: fields } : { loadProfile: async () => fields })));
    const saved = await users.findOne({ clerkId: "d" });
    assert.equal(await users.countDocuments({ clerkId: "d" }), 1);
    assert.ok(normalizeVeyraId(saved.veyraId));
    assert.equal(saved.allowConnectionRequests, true);
    for (const result of results) {
      assert.ok(saved._id.equals(result._id));
      assert.equal(result.veyraId, undefined);
      assert.equal(result.allowConnectionRequests, undefined);
    }
    await provisionUser("d", { profile: { ...fields, fullName: "Updated" } });
    await provisionUser("d", { loadProfile: assert.fail });
    const updated = await users.findOne({ clerkId: "d" });
    assert.equal(updated.veyraId, saved.veyraId);
    assert.equal(updated.fullName, "Updated");
    let attempts = 0;
    await withUniqueVeyraId(code => users.updateOne({ clerkId: "b" },
      { $set: { veyraId: ++attempts === 1 ? saved.veyraId : code } }));
    assert.equal(attempts, 2);
  });

  await t.test("directory, previews and JSON exclude private fields", async () => {
    process.env.IMAGEKIT_PRIVATE_KEY = "local-fixture";
    const { getUsersForSidebar, getConversationsForSidebar } = await import("../src/controllers/message.controller.js");
    const user = await User.findOne({ clerkId: "a" }).select("+veyraId +allowConnectionRequests");
    assert.doesNotMatch(JSON.stringify(user), /veyraId|allowConnectionRequests/);
    for (const handler of [getUsersForSidebar, getConversationsForSidebar]) {
      let body;
      await handler({ user }, { status() { return this; }, json(value) { body = value; } });
      assert.ok(body.length);
      assert.doesNotMatch(JSON.stringify(body), /veyraId|allowConnectionRequests/);
    }
  });

  await t.test("unique pair index, explicit acceptance and independent blocks", async () => {
    await Relationship.createIndexes();
    const [a, b] = await User.distinct("_id");
    assert.equal(await canMessage(a, b), false);
    const pair = await Relationship.create({ memberA: a, memberB: b, status: "pending", requestedBy: a });
    await assert.rejects(Relationship.create({ memberA: b, memberB: a }), { code: 11000 });
    assert.equal(await canMessage(a, b), false);
    pair.status = "accepted";
    await pair.save();
    assert.equal(await canMessage(b, a), true);
    pair.blockedBy = [a, b];
    await assert.rejects(pair.validate());
    pair.status = "removed";
    await pair.save();
    pair.blockedBy.pull(a);
    await pair.save();
    assert.deepEqual([...pair.blockedBy], [b]);
    assert.equal(await canMessage(a, b), false);
  });
});
