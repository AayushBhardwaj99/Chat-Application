import { after, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { EventEmitter } from "node:events";
import { setTimeout as pause } from "node:timers/promises";
import { normalizeCode, validCode } from "../src/lib/connectionCode.js";
import { fileURLToPath } from "node:url";
import { createServer } from "vite";

const vite = await createServer({
  root: fileURLToPath(new URL("../", import.meta.url)),
  configFile: false, envDir: false, server: { middlewareMode: true, hmr: false, watch: null },
  optimizeDeps: { noDiscovery: true },
});
after(() => vite.close());
let persisted;
globalThis.window = {
  localStorage: {
    getItem: () => null,
    setItem(_key, value) { persisted = JSON.parse(value).state; },
  },
};
const { useChatStore: store } = await vite.ssrLoadModule("/src/store/useChatStore.js");
const { maySend } = await vite.ssrLoadModule("/src/store/connections.js");
const { axiosInstance: api } = await vite.ssrLoadModule("/src/lib/axios.js");
const state = store.getState;
const peer = { id: "relationship", user: { _id: "peer" }, revision: 4, canSend: true };
const page = { items: [peer], next: null };

beforeEach(() => {
  state().resetChat();
  api.defaults.adapter = async config => {
    assert.equal(config.method, "get");
    return { data: config.url === "/messages/conversations" ? [] : page };
  };
});

test("pages follow the cursor and deduplicate by relationship ID", async () => {
  const items = Array.from({ length: 51 }, (_, id) => ({ id: String(id) }));
  api.defaults.adapter = async ({ params }) => ({
    data: params.after === "49" ? { items: items.slice(49), next: null } : { items: items.slice(0, 50), next: "49" },
  });
  await state().loadPage("connected");
  await state().loadPage("connected", true);
  assert.deepEqual(state().connected.items, items);
  assert.equal(state().connected.next, null);
});

test("account reset discards delayed code, peer, messages and draft", async () => {
  const late = Promise.withResolvers();
  api.defaults.adapter = () => late.promise;
  state().setActiveConversationId("peer");
  state().setComposerText("private draft");
  assert.deepEqual(persisted, { isSoundEnabled: true });
  const self = state().loadPage("me");
  const history = state().getMessages("peer");
  state().resetChat();
  late.resolve({ data: { veyraId: "private" } });
  await Promise.all([self, history]);
  assert.equal(state().me.veyraId, undefined);
  assert.equal(state().activeConversationId, null);
  assert.equal(state().composerText, "");
  assert.deepEqual(state().messages, []);
});

test("account switch drops in-flight media, request and old socket callbacks", async () => {
  const socket = Object.assign(new EventEmitter(), { connected: true });
  const cleanup = state().subscribeToMessages(socket);
  state().setActiveConversationId("peer");
  await state().refresh(true);
  const pending = Promise.withResolvers();
  let writes = 0;
  api.defaults.adapter = async () => { writes++; return pending.promise; };
  const upload = state().sendMediaMessage({conversationId:"peer",file:new File(["fixture"],"test.png")});
  const request = state().perform("add","fixture");
  await pause(10);
  assert.equal(writes,2);
  state().resetChat();
  socket.emit("newMessage", {senderId:"peer",_id:"old"});
  socket.emit("connections:changed",{eventId:"old"});
  cleanup();
  pending.resolve({data:{_id:"old"}});
  assert.equal(await upload,false);
  await request;
  assert.deepEqual(state().messages,[]);
  assert.deepEqual(state().unreadByConversation,{});
  assert.equal(state().isSendingMedia,false);
  assert.deepEqual(state().busy,[]);
  assert.deepEqual(socket.eventNames(),[]);
});

test("old page cannot override newer authorization", async () => {
  const late = Promise.withResolvers();
  let count = 0;
  api.defaults.adapter = async () => ++count === 1 ? late.promise : { data: { items: [], next: null } };
  const first = state().loadPage("connected");
  await state().loadPage("connected", false, true);
  late.resolve({ data: page });
  await first;
  assert.deepEqual(state().connected.items, []);
});

test("approved new chat, conflicting signals, blocked text and media, 403 recovery", async () => {
  state().setActiveConversationId("peer");
  await state().refresh(true);
  assert.ok(maySend(state()));
  store.setState({ conversations: [{ _id: "peer", canSend: false }] });
  assert.equal(maySend(state()), false);
  state().setComposerText("draft");
  let writes = 0;
  const refreshed = Promise.withResolvers();
  api.defaults.adapter = async config => {
    if (config.method === "post") {
      writes++;
      assert.equal(config.url, "/messages/send/peer");
      throw { response: { status: 403 }, config };
    }
    if (config.url === "/connections") return { data: { items: [], next: null } };
    refreshed.resolve();
    return { data: [{ _id: "peer", canSend: false }] };
  };
  assert.equal(await state().sendTextMessage("peer"), false);
  assert.equal(await state().sendMediaMessage({ conversationId: "peer", file: new Blob() }), false);
  assert.equal(writes, 0);
  store.setState({ conversations: [] });
  assert.equal(await state().sendTextMessage("peer"), false);
  await refreshed.promise;
  assert.equal(writes, 1);
  assert.equal(maySend(state()), false);
  assert.equal(state().composerText, "draft");
  assert.equal(state().messages.length, 0);
});

test("stale accept posts only its revision once and refetches", async () => {
  const requests = [];
  api.defaults.adapter = async config => {
    requests.push(config.url);
    if (config.method === "post") {
      assert.deepEqual(JSON.parse(config.data), { revision: peer.revision });
      throw { response: { status: 409 }, config };
    }
    return { data: config.url === "/messages/conversations" ? [] : page };
  };
  store.setState({ sidebarTab: "connections", connectionTab: "incoming" });
  await state().perform("accept", peer);
  assert.deepEqual(requests.filter(url => url.endsWith("/accept")), ["/connections/requests/relationship/accept"]);
  assert.ok(requests.includes("/connections/requests"));
});

test("socket bursts invalidate immediately, reject late permissions and recover on reconnect", async () => {
  const socket = Object.assign(new EventEmitter(), { connected: true });
  state().setActiveConversationId("peer");
  state().setComposerText("unsent");
  await state().refresh(true);
  const cleanup = state().subscribeToMessages(socket);
  assert.ok(maySend(state()));
  const late = Promise.withResolvers();
  let reads = 0;
  api.defaults.adapter = async ({ url }) => {
    if (url === "/connections" && ++reads === 1) return late.promise;
    return { data: url.startsWith("/messages") ? [] : { items: [], next: null } };
  };
  socket.emit("connections:changed", { eventId: "second" });
  assert.equal(maySend(state()), false);
  await pause(180);
  socket.emit("connections:changed", { eventId: "first" });
  socket.emit("connections:changed", { eventId: "first" });
  late.resolve({ data: page });
  await pause(180);
  assert.equal(reads, 2);
  assert.equal(state().connected.items.length, 0);
  assert.equal(maySend(state()), false);
  assert.equal(state().composerText, "unsent");
  socket.emit("disconnect");
  api.defaults.adapter = async ({ url }) => ({ data: url.startsWith("/messages") ? [] : page });
  await state().refresh(true);
  assert.equal(maySend(state()), false);
  socket.emit("connect");
  await pause(20);
  assert.equal(maySend(state()), true);
  api.defaults.adapter = async () => { throw new Error("offline"); };
  await state().refresh(true);
  assert.equal(maySend(state()), false);
  cleanup();
  assert.deepEqual(socket.eventNames(), []);
});

test("identity invalidation hides old code and never accepts a superseded response", async () => {
  const socket = Object.assign(new EventEmitter(), { connected: true });
  const cleanup = state().bindConnections(socket);
  const late = Promise.withResolvers();
  let reads = 0;
  api.defaults.adapter = async () => ++reads === 1 ? late.promise : { data: { veyraId: "new" } };
  state().showDialog("me");
  await pause(5);
  socket.emit("connections:identity-changed", { eventId: "rotation" });
  assert.equal(state().me.ready, false);
  await pause(160);
  late.resolve({ data: { veyraId: "old" } });
  await pause(5);
  assert.equal(state().me.veyraId, "new");
  socket.emit("disconnect");
  assert.equal(state().me.veyraId, undefined);
  cleanup();
});

test("incoming badge data reconciles beyond 50 with overlapping pages", async () => {
  const rows = Array.from({ length: 54 }, (_, id) => ({ id: String(id), revision: 0 }));
  api.defaults.adapter = async ({ params }) => ({
    data: params.after ? { items: rows.slice(49), next: null } : { items: rows.slice(0, 50), next: "49" },
  });
  await state().loadPage("incoming");
  assert.deepEqual(state().incoming.items, rows);
  assert.equal(state().incoming.next, null);
});

test("idle connected tab reconciles a silent revocation and cleans up its timer", async t => {
  t.mock.timers.enable({ apis: ["Date", "setInterval"], now: Date.now() });
  const socket = Object.assign(new EventEmitter(), { connected: true });
  const cleanup = state().bindConnections(socket);
  state().setActiveConversationId("peer");
  await state().refresh(true);
  let reads = 0;
  api.defaults.adapter = async ({url}) => {
    reads++;
    return { data: url.startsWith("/messages") ? [] : { items: [], next: null } };
  };
  t.mock.timers.tick(59999);
  assert.ok(maySend(state()));
  t.mock.timers.tick(1);
  await pause(10);
  assert.equal(maySend(state()), false);
  cleanup();
  t.mock.timers.tick(120000);
  await pause(10);
  assert.equal(reads, 3);
  assert.deepEqual(socket.eventNames(), []);
});

test("large queues stop at 99+, allow explicit paging and recover after 429", async t => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.now() });
  const rows = Array.from({ length: 1000 }, (_, id) => ({ id: String(id), revision: 0 }));
  let reads = 0;
  api.defaults.adapter = async config => {
    if (++reads === 1) throw { config, response: {status:429, headers:{"retry-after":"10"}} };
    const start = Number(config.params.after ?? 0);
    return { data: { items: rows.slice(start, start + 50), next: String(start + 50) } };
  };
  await state().loadPage("incoming");
  await state().loadPage("incoming");
  assert.equal(reads, 1);
  assert.equal(state().incoming.ready, false);
  t.mock.timers.tick(10001);
  await state().loadPage("incoming");
  assert.equal(reads, 3);
  assert.equal(state().incoming.items.length, 100);
  await state().loadPage("incoming", true);
  assert.equal(state().incoming.items.length, 150);
});

test("QR text only accepts exact normalized discovery codes", () => {
  const valid = "VY-K7MX-9P4R-3T8N";
  assert.ok(validCode(normalizeCode(" " + valid.toLowerCase() + " ")));
  for (const value of ["https://example.org/" + valid, "ID " + valid, "VY-IIII-1234-5678", valid + "#"]) {
    assert.equal(validCode(normalizeCode(value)), false);
  }
});
