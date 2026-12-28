import assert from "node:assert/strict";
import test from "node:test";
import express from "express";
import mongoose from "mongoose";
import Relationship, { approved, canonicalPair } from "../src/models/relationship.model.js";
import User from "../src/models/user.model.js";
import { validContent, mediaFormat, userLimit } from "../src/lib/security.js";

process.env.IMAGEKIT_PRIVATE_KEY = "local-fixture";
const { getMessages, deleteMessages } = await import("../src/controllers/message.controller.js");
const { default: Message } = await import("../src/models/message.model.js");
const { presentMedia } = await import("../src/lib/imagekit.js");
const [alice, bob, carol] = Array.from({ length: 3 }, () => new mongoose.Types.ObjectId());

test("message validation covers text and attachment-only messages", () => {
  for (const value of [null, {}, [], " ", "x".repeat(10001)]) assert.equal(validContent(value, false), false);
  assert.equal(validContent(undefined, true), true);
  assert.equal(validContent("hello", false), true);
});

test("unrecognized file content is rejected", async () => {
  assert.equal(await mediaFormat({ buffer: Buffer.from("plain text"), mimetype: "image/png" }), null);
});

test("message history scopes both directions and visibility to the authenticated user", async t => {
  let filter;
  t.mock.method(Message, "find", query => {
    filter = query;
    return { select() { return this; }, sort() { return this; }, lean: async () => [] };
  });
  await getMessages({ user: { _id: alice }, params: { id: bob } }, { status() { return this; }, json() {} });
  assert.deepEqual(filter, { deletedFor: { $ne: alice }, $or: [{ senderId: alice, receiverId: bob }, { senderId: bob, receiverId: alice }] });
});

test("bulk deletion rejects mixed ownership before writing", async t => {
  const previous = mongoose.connection.client;
  mongoose.connection.client = { topology: { description: { type: "Single" } } };
  t.after(() => { mongoose.connection.client = previous; });
  t.mock.method(Message, "find", filter => {
    assert.equal(filter.senderId, alice);
    return { select() { return this; }, session: async () => [{ senderId: alice, receiverId: bob }] };
  });
  const writes = t.mock.method(Message, "updateMany", () => {});
  let status;
  await deleteMessages({ user: { _id: alice }, body: { messageIds: [String(bob), String(carol)], scope: "everyone" } },
    { status(code) { status = code; return this; }, json() {} });
  assert.equal(status, 403);
  assert.equal(writes.mock.callCount(), 0);
});

test("media presentation signs a fresh delivery URL without mutating storage", () => {
  const original = { image: "https://ik.imagekit.io/example/chat/test.png" };
  const url = new URL(presentMedia(original).image);
  assert.ok(url.searchParams.get("ik-s"));
  assert.ok(Number(url.searchParams.get("ik-t")) > Date.now() / 1000);
  assert.ok(!original.image.includes("?"));
});

test("rate limiting applies per authenticated identity", async t => {
  const app = express();
  let identity = alice;
  app.get("/", (req, res, next) => { req.user = { _id: identity }; next(); }, userLimit(1), (req, res) => res.sendStatus(200));
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port;
  assert.equal((await fetch(url)).status, 200);
  assert.equal((await fetch(url)).status, 429);
  identity = bob;
  assert.equal((await fetch(url)).status, 200);
});

function approvedFixture(t) {
  const initial = { ...canonicalPair(alice, bob), ...approved };
  const pair = { ...initial, __v: 1 };
  t.mock.method(Relationship, "findOne", filter => {
    assert.deepEqual(filter, initial);
    return { select: () => ({ lean: async () => ({ __v: 1 }) }) };
  });
  t.mock.method(Relationship, "exists", async filter => {
    assert.deepEqual(filter, pair);
    return { _id: carol };
  });
  t.mock.method(User, "exists", () => ({ session: async () => true }));
  t.mock.method(mongoose.connection, "transaction", callback => callback({}));
  t.mock.method(Relationship, "updateOne", async filter => {
    assert.deepEqual(filter, pair);
    return { modifiedCount: 1 };
  });
}

test("successful sends derive identity from the session and target the recipient room", async t => {
  const { sendMessage } = await import("../src/controllers/message.controller.js");
  const { io } = await import("../src/lib/socket.js");
  approvedFixture(t);
  t.mock.method(Message.prototype, "save", async function () { return this; });
  let room;
  t.mock.method(io, "to", target => { room = target; return { emit() {} }; });
  let result;
  await sendMessage({ user: { _id: alice }, params: { id: String(bob) }, body: { senderId: carol, text: "hello" } },
    { status(code) { assert.equal(code, 201); return this; }, json(value) { result = value; } });
  assert.equal(String(result.senderId), String(alice));
  assert.equal(String(result.receiverId), String(bob));
  assert.equal(room, String(bob));
});

test("signed-out requests cannot enter message routes", async t => {
  const { clerkMiddleware } = await import("@clerk/express");
  const { default: routes } = await import("../src/routes/message.route.js");
  const app = express();
  app.use(clerkMiddleware({ publishableKey: "pk_test_" + Buffer.from("fixture.clerk.accounts.dev$").toString("base64"), secretKey: "sk_test_fixture" }));
  app.use("/api/messages", routes);
  const server = app.listen(0, "127.0.0.1");
  await new Promise(resolve => server.once("listening", resolve));
  t.after(() => server.close());
  const url = "http://127.0.0.1:" + server.address().port + "/api/messages/conversations";
  assert.equal((await fetch(url)).status, 401);
});
test("retrying a saved message returns the same ID without another insert", async t => {
  approvedFixture(t);
  const { sendMessage } = await import("../src/controllers/message.controller.js");
  const key = "442aa429-eb08-4818-90a5-fae80063db71";
  const prior = { _id: carol, senderId: alice, receiverId: bob, text: "hello" };
  t.mock.method(Message, "findOne", filter => {
    assert.deepEqual(filter, { senderId: alice, receiverId: String(bob), requestKey: key });
    return { select() { return this; }, lean: async () => ({ ...prior }) };
  });
  const saves = t.mock.method(Message.prototype, "save", async () => {});
  let result;
  await sendMessage({ user: { _id: alice }, params: { id: String(bob) }, body: { text: "hello" }, headers: { "idempotency-key": key } },
    { status(code) { assert.equal(code, 200); return this; }, json(value) { result = value; } });
  assert.equal(result._id, carol);
  assert.equal(saves.mock.callCount(), 0);
});
