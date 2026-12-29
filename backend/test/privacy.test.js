import test from "node:test";
import assert from "node:assert/strict";
import { createRequire, registerHooks } from "node:module";
import { once } from "node:events";
import { randomUUID, randomBytes, createHmac } from "node:crypto";
import { setTimeout as pause } from "node:timers/promises";
import mongoose from "mongoose";
import express from "express";
import { startMongo } from "../test-support/mongo.js";
import User from "../src/models/user.model.js";
import Message from "../src/models/message.model.js";
import Relationship, { canonicalPair, canMessage } from "../src/models/relationship.model.js";
import { generateVeyraId } from "../src/lib/veyraId.js";
import { Window } from "../src/lib/limits.js";

// Only replace the Clerk SDK boundary in this isolated Node test process.
const clerk = `
  export const clerkClient = {};
  export const getAuth = req => ({ userId: ["a","b","c"].includes(req.headers.authorization) ? req.headers.authorization : null });
  export function verifyToken(sub) {
    if (sub === "expired") return { sub: "a", sid: "test", exp: Date.now()/1000 - 1 };
    if (!["a","b","c"].includes(sub)) throw Error();
    return { sub, sid: "test", exp: Date.now()/1000 + 300 };
  }
`;

async function waitFor(check) {
  for (let attempt = 0; attempt < 100; attempt++) {
    if (check()) return;
    await pause(20);
  }
  assert.fail("Expected event did not arrive");
}

test("private connections on a MongoDB replica set", { skip: !process.env.MONGOD_PATH, timeout: 90000 }, async t => {
  const uri = await startMongo(t, true);
  await mongoose.connect(uri, { serverSelectionTimeoutMS: 10000 });
  await Promise.all([User.init(), Message.init(), Relationship.init(), Window.init()]);
  process.env.IMAGEKIT_PRIVATE_KEY = "local-fixture";
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (["@clerk/express", "@clerk/backend"].includes(specifier)) {
        return { url: "data:text/javascript," + encodeURIComponent(clerk), shortCircuit: true };
      }
      return next(specifier, context);
    },
  });
  const { app, server, io } = await import("../src/lib/socket.js");
  const { chatMedia } = await import("../src/lib/imagekit.js");
  app.use(express.json());
  app.use("/api/messages", (await import("../src/routes/message.route.js")).default);
  app.use("/api/connections", (await import("../src/routes/connection.route.js")).default);
  hooks.deregister();
  const webhookKey = randomBytes(32);
  process.env.CLERK_WEBHOOK_SIGNING_SECRET = "whsec_" + webhookKey.toString("base64");
  app.use("/webhook", express.raw({ type: "application/octet-stream" }),
    (await import("../src/webhooks/clerk.webhooks.js")).default);
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  const base = "http://127.0.0.1:" + server.address().port;
  const clients = [];
  t.after(async () => {
    clients.forEach(client => client.disconnect());
    await new Promise(resolve => io.close(resolve));
  });
  const [a, b, c] = await User.create(["a", "b", "c"].map(clerkId => ({
    clerkId, email: clerkId + "@example.test", fullName: clerkId, veyraId: generateVeyraId(),
  })));
  const pair = canonicalPair(a._id, b._id);
  async function call(actor, path, body, method = body === undefined ? "GET" : "POST", key) {
    const headers = { authorization: actor };
    if (key) headers["idempotency-key"] = key;
    if (body !== undefined && !(body instanceof FormData)) {
      headers["content-type"] = "application/json";
      body = JSON.stringify(body);
    }
    const response = await fetch(base + "/api/" + path, { method, headers, body });
    const text = await response.text();
    if (!path.startsWith("connections/me")) assert.doesNotMatch(text, /veyraId|blockedBy|clerkId|@example|allowConnectionRequests/);
    return { status: response.status, data: text ? JSON.parse(text) : null };
  }
  const request = (actor, veyraId) => call(actor, "connections/requests", { veyraId });
  const act = (actor, row, action) => call(actor, "connections/requests/" + row.id + "/" + action, { revision: row.revision });
  const send = (actor, peer, body = { text: "hello" }, key) => call(actor, "messages/send/" + peer.id, body, "POST", key);
  const change = (actor, id, action, body = {}) => call(actor, "connections/" + id + "/" + action, body);
  const pref = value => call("b", "connections/me/preferences", { allowConnectionRequests: value }, "PATCH");
  const rotate = () => call("b", "connections/me/rotate", {});
  const reset = async () => {
    await Relationship.deleteMany({});
    await Window.deleteMany({});
    await Message.deleteMany({});
    await User.updateOne({ _id: b._id }, { $set: { veyraId: b.veyraId, allowConnectionRequests: true } });
  };
  const connectPair = async () => {
    const result = await request("a", b.veyraId);
    assert.equal(result.status, 201);
    assert.equal((await act("b", result.data, "accept")).status, 204);
    return (await call("a", "connections")).data.items[0];
  };

  await t.test("authentication, own code, empty directory, pre-approval send and unavailable codes", async () => {
    assert.equal((await call("unknown", "connections/me")).status, 401);
    assert.equal((await fetch(base + "/api/connections/me")).status, 401);
    assert.equal((await request("a", a.veyraId)).status, 404);
    assert.equal((await call("c","messages/invalid")).status, 400);
    assert.equal((await call("c","connections/requests?direction=incoming&after=bad")).status,400);
    assert.equal((await call("a", "connections/me")).data.veyraId, a.veyraId);
    assert.deepEqual((await call("a", "messages/users")).data, []);
    assert.equal((await send("a", b)).status, 403);
    assert.equal((await send("b", a)).status, 403);
    assert.equal((await pref("false")).status, 400);
    assert.equal((await pref(false)).status, 200);
    const unknown = await request("a", generateVeyraId());
    assert.equal(unknown.status, 404);
    assert.deepEqual(await request("a", b.veyraId), unknown);
    await pref(true);
    const rotated = await rotate();
    assert.equal(rotated.status, 200);
    assert.notEqual(rotated.data.veyraId, b.veyraId);
    assert.deepEqual(await request("a", b.veyraId), unknown);
    assert.equal(await Message.countDocuments(), 0);
  });

  await t.test("duplicate and reversed requests, ownership, rotation, acceptance, messaging and removal", async () => {
    await reset();
    const [first, second] = await Promise.all([request("a", b.veyraId), request("a", b.veyraId)]);
    assert.deepEqual([first.status, second.status].sort(), [200, 201]);
    assert.deepEqual(first.data, second.data);
    const row = first.data;
    assert.equal((await request("b", a.veyraId)).status, 404);
    assert.equal(await Relationship.countDocuments(), 1);
    assert.equal((await call("b", "connections/requests?direction=incoming")).data.items[0].user.fullName, "a");
    assert.equal((await call("a", "connections/requests?direction=outgoing")).data.items[0].user, undefined);
    assert.equal((await act("a", row, "accept")).status, 404);
    assert.equal((await act("b", row, "cancel")).status, 404);
    assert.equal((await act("c", row, "accept")).status, 404);
    await rotate();
    await pref(false);
    assert.equal((await act("b", row, "accept")).status, 204);
    await rotate();
    assert.equal((await call("a", "messages/users")).data[0]._id, b.id);
    assert.deepEqual((await call("c", "messages/users")).data, []);
    const key = randomUUID();
    const message = await send("a", b, { text: "hello", senderId: c.id }, key);
    assert.equal(message.status, 201);
    assert.equal(message.data.senderId, a.id);
    assert.equal((await send("a", b, { text: "retry" }, key)).status, 200);
    assert.equal((await send("b", a)).status, 201);
    assert.equal((await send("c", a)).status, 403);
    assert.deepEqual((await call("c", "messages/" + a.id)).data, []);
    const accepted = (await call("a", "connections")).data.items[0];
    assert.equal((await change("c", row.id, "block")).status, 404);
    assert.equal((await change("a", row.id, "remove", { revision: accepted.revision })).status, 204);
    assert.equal((await send("a", b, { text: "retry" }, key)).status, 403);
    assert.equal((await call("a", "messages/conversations")).data[0].canSend, false);
    assert.equal((await call("b", "messages/" + a.id)).data.length, 2);
    const deletion = { messageIds: [message.data._id], scope: "everyone" };
    assert.equal((await call("b", "messages/delete", deletion)).status, 403);
    assert.equal((await call("a", "messages/delete", deletion)).status, 200);
    assert.equal((await call("b", "messages/" + a.id)).data.length, 1);
  });

  await t.test("cancel, decline, cooldowns and stale generations", async () => {
    await reset();
    const old = (await request("a", b.veyraId)).data;
    assert.equal((await act("a", old, "cancel")).status, 204);
    assert.equal((await send("a", b)).status, 403);
    assert.equal((await request("a", b.veyraId)).status, 404);
    await Relationship.updateOne(pair, { $unset: { retryAfter: 1 } });
    const current = (await request("a", b.veyraId)).data;
    assert.equal(current.id, old.id);
    for (const action of ["accept", "cancel", "decline"]) {
      assert.equal((await act(action === "cancel" ? "a" : "b", old, action)).status, 409);
    }
    assert.equal((await act("b", current, "decline")).status, 204);
    assert.equal((await request("a", b.veyraId)).status, 404);
    assert.equal((await send("b", a)).status, 403);
  });

  await t.test("strict inputs, concurrent acceptance and per-user deletion after removal", async () => {
    await reset();
    assert.equal((await call("a", "connections/requests", { veyraId: b.veyraId, actor: c.id })).status, 400);
    assert.equal((await call("a", "connections/requests", { veyraId: b.id })).status, 400);
    assert.equal((await call("b", "connections/me/preferences",
      { allowConnectionRequests: true, actor: a.id }, "PATCH")).status, 400);
    const pending = (await request("a", b.veyraId)).data;
    const results = await Promise.all([act("b", pending, "accept"), act("b", pending, "accept")]);
    assert.deepEqual(results.map(result => result.status).sort(), [204, 409]);
    const row = (await call("b", "connections")).data.items[0];
    const message = await send("a", b);
    assert.equal((await change("b", row.id, "remove", { revision: row.revision })).status, 204);
    const body = { messageIds: [message.data._id], scope: "self" };
    assert.equal((await call("c", "messages/delete", body)).status, 403);
    assert.equal((await call("b", "messages/delete", body)).status, 200);
    assert.deepEqual((await call("b", "messages/conversations")).data, []);
    assert.equal((await call("a", "messages/" + b.id)).data.length, 1);
  });

  await t.test("history-only blocking, independent flags and fresh approval", async () => {
    await reset();
    await Message.create({ senderId: a._id, receiverId: b._id, text: "legacy" });
    assert.equal((await call("c", "connections/history/" + a.id + "/block", {})).status, 404);
    assert.equal((await call("b", "connections/history/" + a.id + "/block", {})).status, 204);
    const { id } = (await call("b", "connections/blocked")).data.items[0];
    assert.equal((await change("a", id, "unblock")).status, 404);
    assert.equal((await change("a", id, "block")).status, 204);
    assert.equal((await change("b", id, "unblock")).status, 204);
    assert.deepEqual(await request("b", a.veyraId), await request("b", generateVeyraId()));
    assert.equal((await change("a", id, "unblock")).status, 204);
    assert.equal((await send("b", a)).status, 403);
    await connectPair();
    assert.equal((await send("a", b)).status, 201);
  });

  await t.test("simultaneous opposite requests, accept/cancel and accept/block", async () => {
    await reset();
    const crossed = await Promise.all([request("a", b.veyraId), request("b", a.veyraId)]);
    assert.deepEqual(crossed.map(item => item.status).sort(), [201, 404]);
    const row = crossed.find(item => item.status === 201).data;
    const [sender, recipient] = crossed[0].status === 201 ? ["a", "b"] : ["b", "a"];
    assert.equal(await Relationship.countDocuments(), 1);
    const actions = await Promise.all([act(recipient, row, "accept"), act(sender, row, "cancel")]);
    assert.deepEqual(actions.map(item => item.status).sort(), [204, 409]);
    await reset();
    const pending = (await request("a", b.veyraId)).data;
    const [, block] = await Promise.all([act("b", pending, "accept"), change("a", pending.id, "block")]);
    assert.equal(block.status, 204);
    assert.equal(await canMessage(a._id, b._id), false);
  });

  // Pause a specific database operation while the competing HTTP action commits.
  async function interleave(t, matches, start, interrupt) {
    const reached = Promise.withResolvers();
    const resume = Promise.withResolvers();
    const original = mongoose.Query.prototype.exec;
    const hook = t.mock.method(mongoose.Query.prototype, "exec", async function (...args) {
      if (matches(this)) {
        hook.mock.restore();
        reached.resolve();
        await resume.promise;
      }
      return original.apply(this, args);
    });
    const pending = start();
    try {
      await Promise.race([reached.promise, pending.then(() => assert.fail("Missing write barrier"))]);
      await interrupt();
    } finally {
      resume.resolve();
    }
    return pending;
  }

  for (const operation of ["rotate", "disable"]) {
    await t.test("request rechecks eligibility across " + operation, async t => {
      await reset();
      const result = await interleave(t,
        q => q.model === User && q.op === "findOneAndUpdate" && q.getFilter().allowConnectionRequests,
        () => request("a", b.veyraId),
        async () => assert.equal((await (operation === "rotate" ? rotate() : pref(false))).status, 200));
      assert.equal(result.status, 404);
      assert.equal(await Relationship.countDocuments(), 0);
    });
  }

  for (const action of ["remove", "block"]) {
    await t.test("revocation wins against an in-flight send during " + action, async t => {
      await reset();
      const row = await connectPair();
      const result = await interleave(t,
        q => q.model === Relationship && q.op === "updateOne" && q.getUpdate().$inc?.sendFence,
        () => send("a", b),
        async () => {
          const body = action === "remove" ? { revision: row.revision } : {};
          assert.equal((await change("b", row.id, action, body)).status, 204);
        });
      assert.equal(result.status, 403);
      assert.equal(await Message.countDocuments(), 0);
    });
  }

  await t.test("a send holding the pair write commits before a competing removal", async t => {
    await reset();
    const row = await connectPair();
    const saving = Promise.withResolvers();
    const removing = Promise.withResolvers();
    const save = Message.prototype.save;
    const update = Relationship.prototype.save;
    t.mock.method(Message.prototype, "save", async function (options) {
      saving.resolve();
      await removing.promise;
      return save.call(this, options);
    });
    t.mock.method(Relationship.prototype, "save", function (options) {
      removing.resolve();
      return update.call(this, options);
    });
    const sending = send("a", b);
    await saving.promise;
    const removal = change("b", row.id, "remove", { revision: row.revision });
    assert.equal((await sending).status, 201);
    assert.equal((await removal).status, 204);
    assert.equal((await send("a", b)).status, 403);
    assert.equal(await Message.countDocuments(), 1);
  });

  await t.test("shared submission, mutation, rotation and recipient budgets", async t => {
    // Keep a fixed window even when the test starts near a minute boundary.
    const now = Date.now();
    t.mock.method(Date, "now", () => now);
    await reset();
    for (let i = 0; i < 10; i++) {
      assert.equal((await request("a", i % 2 ? "bad" : generateVeyraId())).status, i % 2 ? 400 : 404);
    }
    assert.equal((await request("a", b.veyraId)).status, 429);
    for (let i = 0; i < 3; i++) assert.equal((await rotate()).status, 200);
    assert.equal((await rotate()).status, 429);
    await reset();
    for (let i = 0; i < 10; i++) await request("a", b.veyraId);
    assert.equal((await request("a", b.veyraId)).status, 429);
    assert.equal(await Relationship.countDocuments(), 1);
    await reset();
    const { consume } = await import("../src/lib/limits.js");
    for (let i = 0; i < 30; i++) await consume("inbox:" + b.id, 30, 3600);
    assert.equal((await request("a", b.veyraId)).status, 404);
    for (let i = 0; i < 40; i++) await consume("mutation:" + a.id, 40, 60);
    assert.equal((await change("a", c.id, "block")).status, 429);
  });

  await t.test("unauthorized media, upload retries, revoked uploads and history", async t => {
    await reset();
    function image() {
      const form = new FormData();
      const bytes = Buffer.from("iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=", "base64");
      form.set("media", new Blob([bytes], { type: "image/png" }), "photo.png");
      return form;
    }
    const uploaded = Promise.withResolvers();
    const resume = Promise.withResolvers();
    const uploads = t.mock.method(chatMedia, "upload", async () => {
      uploaded.resolve();
      await resume.promise;
      const fileId = randomUUID();
      return { url: "https://ik.imagekit.io/test/" + fileId, fileId };
    });
    const discard = t.mock.method(chatMedia, "discard", async () => {});
    assert.equal((await send("a", b, image())).status, 403);
    const video = new FormData();
    video.set("media", new Blob(["fixture"], { type:"video/mp4" }), "clip.mp4");
    assert.equal((await send("c", b, video)).status,403);
    assert.equal(uploads.mock.callCount(), 0);
    const row = await connectPair();
    const key = randomUUID();
    const pending = send("a", b, image(), key);
    await Promise.race([uploaded.promise, pending.then(() => assert.fail("Upload did not start"))]);
    assert.equal((await send("a", b, image(), key)).status, 409);
    assert.equal((await change("b", row.id, "block")).status, 204);
    await change("b", row.id, "unblock");
    await connectPair();
    resume.resolve();
    assert.equal((await pending).status, 403);
    await waitFor(() => discard.mock.callCount() === 1);
    assert.equal(uploads.mock.callCount(), 1);
    assert.equal(await Message.countDocuments(), 0);
    const second = randomUUID();
    assert.equal((await send("a", b, image(), second)).status, 201);
    assert.equal((await send("a", b, image(), second)).status, 200);
    assert.equal(uploads.mock.callCount(), 2);
    const original = mongoose.connection.transaction.bind(mongoose.connection);
    const uncertain = t.mock.method(mongoose.connection, "transaction", async callback => {
      await original(callback);
      throw Object.assign(Error("lost commit response"), {
        hasErrorLabel: label => label === "UnknownTransactionCommitResult",
      });
    });
    const lost = randomUUID();
    assert.equal((await send("a", b, image(), lost)).status, 503);
    uncertain.mock.restore();
    assert.equal((await send("a", b, image(), lost)).status, 200);
    assert.equal(discard.mock.callCount(), 1);
    assert.equal(uploads.mock.callCount(), 3);
    assert.equal(await Message.countDocuments(), 2);
    await change("a", row.id, "block");
    assert.match((await call("b", "messages/" + a.id)).data[0].image, /ik.imagekit.io/);
  });

  await t.test("post-commit invalidations stay in participant rooms and omit private state", async t => {
    await reset();
    const frontend = createRequire(new URL("../../frontend/package.json", import.meta.url));
    const { io: client } = frontend("socket.io-client");
    const sockets = ["a", "b", "b", "c"].map(token => {
      const socket = client(base, { transports: ["websocket"], auth: { token }, forceNew: true });
      socket.events = [];
      socket.onAny((name, payload) => {
        if (name.startsWith("connections:")) socket.events.push({ name, payload });
      });
      return socket;
    });
    t.after(() => sockets.forEach(socket => socket.disconnect()));
    await Promise.all(sockets.map(socket => once(socket, "connect")));
    const [alice, bob, tab, other] = sockets;
    const counts = () => sockets.map(socket => socket.events.length);
    await request("c", generateVeyraId());
    const original = Relationship.prototype.save;
    const failure = t.mock.method(Relationship.prototype, "save", async function (options) {
      await original.call(this, options);
      throw new Error("Simulated rollback");
    });
    assert.equal((await request("a", b.veyraId)).status, 503);
    failure.mock.restore();
    assert.equal(await Relationship.countDocuments(), 0);
    await pause(60);
    assert.deepEqual(counts(), [0, 0, 0, 0]);
    let attempts = 0;
    const retry = t.mock.method(Relationship.prototype, "save", async function (options) {
      const result = await original.call(this, options);
      if (++attempts === 1) {
        const error = new mongoose.mongo.MongoError("Simulated transaction conflict");
        error.addErrorLabel("TransientTransactionError");
        throw error;
      }
      return result;
    });
    const pending = await request("a", b.veyraId);
    retry.mock.restore();
    assert.equal(attempts, 2);
    assert.equal(pending.status, 201);
    assert.equal((await request("a", b.veyraId)).status, 200);
    await waitFor(() => tab.events.length > 0);
    assert.deepEqual(counts(), [1, 1, 1, 0]);
    assert.equal((await act("b", pending.data, "accept")).status, 204);
    assert.equal((await change("a", pending.data.id, "block")).status, 204);
    assert.equal((await change("a", pending.data.id, "unblock")).status, 204);
    await Message.create({ senderId: a._id, receiverId: b._id, text: "history" });
    assert.equal((await call("a", "connections/history/" + b.id + "/block", {})).status, 204);
    await rotate();
    await pref(false);
    await waitFor(() => tab.events.length >= 5 && bob.events.length >= 5 && alice.events.length >= 5);
    assert.deepEqual(counts(), [5, 5, 5, 0]);
    assert.ok(alice.events.every(event => event.name === "connections:changed"));
    assert.equal(other.events.length, 0);
    for (const socket of [bob, tab]) {
      assert.deepEqual(socket.events.map(event => event.name), [
        "connections:changed", "connections:changed", "connections:changed",
        "connections:identity-changed", "connections:identity-changed",
      ]);
    }
    for (const { payload } of sockets.flatMap(socket => socket.events)) {
      assert.deepEqual(Object.keys(payload), ["eventId"]);
      assert.match(payload.eventId, /^[a-f\d-]{36}$/);
    }
  });

  await t.test("authenticated sockets isolate rooms, presence, typing and delivery across tabs and reconnects", async () => {
    await reset();
    const frontend = createRequire(new URL("../../frontend/package.json", import.meta.url));
    const { io: client } = frontend("socket.io-client");
    function open(token) {
      const socket = client(base, { transports: ["websocket"], auth: { token }, forceNew: true, reconnection: false });
      clients.push(socket);
      socket.presence = [];
      socket.typing = [];
      socket.messages = [];
      socket.on("getOnlineUsers", ids => socket.presence.push(ids));
      socket.on("typing", event => socket.typing.push(event));
      socket.on("newMessage", message => socket.messages.push(message));
      return socket;
    }
    const bad = open("bad");
    await once(bad, "connect_error");
    await once(open("expired"), "connect_error");
    const alice = open("a");
    const bob = open("b");
    const other = open("c");
    await waitFor(() => [alice, bob, other].every(socket => socket.presence.length));
    assert.deepEqual(alice.presence.at(-1), []);
    const type = socket => socket.emit("typing", { receiverId: b.id, active: true, senderId: a.id });
    type(alice);
    other.emit("join", b.id);
    other.emit("sendMessage", { receiverId: b.id, text: "hello" });
    await pause(150);
    assert.equal(bob.typing.length, 0);
    assert.equal(await Message.countDocuments(), 0);
    const row = await connectPair();
    await waitFor(() => alice.presence.at(-1).includes(b.id) && bob.presence.at(-1).includes(a.id));
    const second = open("a");
    await waitFor(() => second.presence.at(-1)?.includes(b.id));
    alice.disconnect();
    type(second);
    await waitFor(() => bob.typing.length === 1);
    assert.deepEqual(bob.typing[0], { senderId: a.id, active: true });
    type(other);
    const key = randomUUID();
    const responses = await Promise.all([send("a", b, { text: "once" }, key), send("a", b, { text: "once" }, key)]);
    assert.deepEqual(responses.map(r => r.status).sort(), [200, 201]);
    await waitFor(() => bob.messages.length === 1);
    assert.doesNotMatch(JSON.stringify(bob.messages), /requestKey|blockedBy|veyraId|email/);
    assert.equal((await change("a", row.id, "block")).status, 204);
    await waitFor(() => !second.presence.at(-1).length && !bob.presence.at(-1).length);
    await pause(120);
    type(second);
    assert.equal((await send("a", b)).status, 403);
    alice.connect();
    await waitFor(() => alice.connected && alice.presence.at(-1).length === 0);
    type(alice);
    await pause(150);
    assert.equal(bob.typing.length, 1);
    assert.equal(bob.messages.length, 1);
    assert.equal(other.messages.length, 0);
    assert.deepEqual(other.presence.flat(), []);
    assert.equal(io.sockets.adapter.rooms.get(b.id).size, 1);
  });

  await t.test("silent revocation, concurrent retries, bulk delete and database errors", async t => {
    await reset();
    const row = await connectPair();
    const start = performance.now();
    const key = randomUUID();
    const replies = await Promise.all(Array.from({length: 6}, () => send("a", b, {text:"retry"}, key)));
    assert.deepEqual(replies.map(r => r.status).sort(), [200,200,200,200,200,201]);
    console.log("six retries ms", Math.round(performance.now()-start));
    assert.equal(await Message.countDocuments(), 1);
    const second = await send("a", b);
    const body = {messageIds:[replies[0].data._id, second.data._id], scope:"everyone"};
    assert.equal((await call("b", "messages/delete", body)).status, 403);
    assert.equal((await call("a", "messages/delete", body)).status, 200);
    assert.equal((await send("a", b, {text:"retry"}, key)).status, 409);
    assert.deepEqual((await call("b","messages/" + a.id)).data, []);
    const down = t.mock.method(mongoose.connection, "transaction", async () => { throw Error("unavailable"); });
    assert.equal((await send("b", a)).status, 503);
    down.mock.restore();
    // Commit the same state change without invoking the postcommit publisher.
    await Relationship.updateOne({_id:row.id}, {$set:{status:"removed"}, $inc:{__v:1}});
    assert.equal((await send("b", a)).status, 403);
    assert.equal(await Message.countDocuments(), 2);
  });

  await t.test("queue load and pagination", async () => {
    await reset();
    let size = 0;
    for (const n of [0, 1, 50, 51, 99, 100, 1000]) {
      const rows = Array.from({ length: n - size }, () => {
        const requestedBy = new mongoose.Types.ObjectId();
        return { ...canonicalPair(c._id, requestedBy), requestedBy, requestedAt: new Date(),
          status: "pending", blockedBy: [], __v: 0 };
      });
      if (rows.length) await Relationship.collection.insertMany(rows);
      size = n;
      const start = performance.now();
      let after, reads = 0, count = 0;
      do {
        const result = await call("c", "connections/requests?direction=incoming" + (after ? "&after=" + after : ""));
        assert.equal(result.status, 200);
        reads++;
        count += result.data.items.length;
        after = result.data.next;
        if (reads === 2) console.log("first100", n, Math.round(performance.now()-start));
      } while (after);
      assert.equal(count, n);
      console.log("queue", n, reads, Math.round(performance.now()-start), "ms heapMiB", Math.round(process.memoryUsage().heapUsed/1048576));
    }
  });

  await t.test("signed deletion is retryable and fences in-flight sends", async t => {
    await reset();
    await connectPair();
    assert.equal((await request("c", b.veyraId)).status, 201);
    assert.equal((await send("a", b)).status, 201);
    const body = JSON.stringify({ type: "user.deleted", object: "event", data: { id: "b" } });
    const id = "msg_" + randomUUID();
    const timestamp = String(Math.floor(Date.now()/1000));
    const signature = createHmac("sha256", webhookKey).update([id, timestamp, body].join(".")).digest("base64");
    const deliver = (payload = body) => fetch(base + "/webhook", { method: "POST", body: payload,
      headers: { "content-type": "application/octet-stream", "svix-id": id,
        "svix-timestamp": timestamp, "svix-signature": "v1," + signature } });
    assert.equal((await deliver(body + " ")).status, 400);
    const find = Relationship.find;
    const fail = t.mock.method(Relationship, "find", function (filter, ...args) {
      if (filter.status?.$in) throw Error("cleanup failure");
      return find.call(this, filter, ...args);
    });
    const failed = await deliver();
    fail.mock.restore();
    assert.equal(failed.status, 503);
    assert.ok(await User.exists({ _id: b._id }), "lost the handle needed to retry closure");
    const result = await interleave(t,
      q => q.model === Relationship && q.op === "updateOne" && q.getUpdate().$inc?.sendFence,
      () => send("a", b), async () => assert.equal((await deliver()).status, 200));
    assert.equal(result.status, 403);
    assert.equal((await deliver()).status, 200);
    assert.equal(await User.exists({ _id: b._id }), null);
    assert.equal(await Relationship.countDocuments({status:"removed"}), 2);
    assert.equal(await Message.countDocuments(), 1);
    assert.ok(!io.sockets.adapter.rooms.has(b.id));
  });
});
