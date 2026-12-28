import test from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { createRequire, registerHooks } from "node:module";
import { resolve } from "node:path";
import mongoose from "mongoose";
import cors from "cors";
import express from "express";
import { startMongo } from "./mongo.js";
import User from "../src/models/user.model.js";
import Message from "../src/models/message.model.js";
import Relationship from "../src/models/relationship.model.js";
import { Window } from "../src/lib/limits.js";
import { generateVeyraId } from "../src/lib/veyraId.js";

const { chromium } = createRequire(import.meta.url)("playwright");
const frontend = createRequire(resolve("frontend/package.json"));
const { createServer } = frontend("vite");
const clerk = `
  export const clerkClient = {};
  export const getAuth = req => ({userId: req.headers.authorization?.split(" ")[1]});
  export function verifyToken(sub) {
    if (!["a","b","c"].includes(sub)) throw new Error();
    return { sub, sid: "test", exp: Date.now()/1000 + 600 };
  }
`;

test("isolated Veyra connections in Chrome", { timeout: 180000 }, async t => {
  assert.ok(process.env.MONGOD_PATH);
  const cleanup = [];
  const resources = { after: close => cleanup.unshift(close) };
  t.after(async () => {
    for (const close of cleanup) await close();
  });
  await mongoose.connect(await startMongo(resources, true));
  await Promise.all([User.init(), Message.init(), Relationship.init(), Window.init()]);
  await User.create(["Avery", "Sam", "Riley"].map((fullName, index) => ({
    fullName, clerkId: "abc"[index], email: index + "@example.test", veyraId: generateVeyraId(),
  })));
  process.env.IMAGEKIT_PRIVATE_KEY = "local-fixture";
  const origin = "http://127.0.0.1:5179";
  process.env.FRONTEND_URL = origin;
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (["@clerk/express", "@clerk/backend"].includes(specifier)) {
        return { url: "data:text/javascript," + encodeURIComponent(clerk), shortCircuit: true };
      }
      return next(specifier, context);
    },
  });
  const { app, server, io } = await import("../src/lib/socket.js");
  app.use(cors({ origin, credentials: true }), express.json());
  app.use("/api/auth", (await import("../src/routes/auth.route.js")).default);
  app.use("/api/messages", (await import("../src/routes/message.route.js")).default);
  app.use("/api/connections", (await import("../src/routes/connection.route.js")).default);
  hooks.deregister();
  server.listen(0, "127.0.0.1");
  await once(server, "listening");
  resources.after(() => new Promise(done => io.close(done)));
  const api = "http://127.0.0.1:" + server.address().port;
  const vite = await createServer({
    root: resolve("frontend"), envDir: false,
    define: { "import.meta.env.VITE_API_URL": JSON.stringify(api) },
    resolve: { alias: { "@clerk/react": resolve("frontend/test/clerkFixture.js") } },
    server: { host: "127.0.0.1", port: 5179, strictPort: true, watch: null },
  });
  await vite.listen();
  resources.after(() => vite.close());
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  resources.after(() => browser.close());
  const context = await browser.newContext({ viewport: { width: 1280, height: 800 },
    permissions: ["clipboard-read", "clipboard-write"], colorScheme: "dark", reducedMotion: "reduce" });
  await context.route("**/*", route => {
    const url = new URL(route.request().url());
    return [origin, api].includes(url.origin) ? route.continue() : route.abort();
  });
  const errors = [];
  async function open(actor) {
    const page = await context.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", error => errors.push(error.name));
    await page.addInitScript(value => { window.testAccount = value; }, actor);
    await page.goto(origin);
    await page.waitForFunction(async () => {
      const { useChatStore } = await import("/src/store/useChatStore.js");
      const state = useChatStore.getState();
      return state.incoming.ready && !state.offline && !state.permissionsPending;
    });
    return page;
  }
  const click = (page, name) => page.getByRole("button", { name, exact: true }).first().click();
  const text = (page, value) => page.getByText(value, { exact: true }).first();
  const dialog = page => page.getByRole("dialog");
  const code = page => page.locator(".cn-code strong");
  const badge = page => page.locator(".workspace-switch .cn-badge");
  const composer = page => page.getByPlaceholder("Write a message...");
  async function capture(page, name, target = page) {
    if (!process.env.VEYRA_CAPTURE) return;
    await target.screenshot({ path: "docs/images/realtime-" + name + ".png", animations: "disabled",
      maskColor: "#69525e", mask: [page.locator(".cn-code strong,.cn-code > svg,.workspace-profile p.text-xs")] });
  }
  const a = await open("a");
  const b = await open("b");
  const tab = await open("b");
  const c = await open("c");
  await tab.setViewportSize({ width: 390, height: 844 });
  await tab.emulateMedia({ colorScheme: "light" });
  await tab.evaluate(() => {
    document.documentElement.dataset.theme = "light";
    document.documentElement.classList.remove("dark");
    document.documentElement.dataset.themePreset = "sky";
  });
  await click(b, "My Veyra ID");
  await click(tab, "My Veyra ID");
  const previous = await code(tab).textContent();
  await click(b, "Regenerate Veyra ID");
  await click(b, "Regenerate");
  await tab.waitForFunction(old => {
    const value = document.querySelector(".cn-code strong")?.textContent;
    return value && value !== old;
  }, previous);
  const current = await code(b).textContent();
  assert.ok(current === await code(tab).textContent());
  const oldRequest = await fetch(api + "/api/connections/requests", {
    method: "POST", headers: { authorization: "Bearer a", "content-type": "application/json" },
    body: JSON.stringify({ veyraId: previous }),
  });
  assert.equal(oldRequest.status, 404);
  await b.getByRole("switch").click();
  await tab.locator('[role=switch][aria-checked=false]').waitFor();
  await b.locator('[role=switch][aria-checked=false]').click();
  await tab.locator('[role=switch][aria-checked=true]').waitFor();
  await capture(tab, "identity", dialog(tab));
  const png = await tab.locator(".cn-code > svg").screenshot();
  const { createElement } = frontend("react");
  const { renderToStaticMarkup } = frontend("react-dom/server");
  const { QRCodeSVG } = frontend("qrcode.react");
  const urlSymbol = renderToStaticMarkup(createElement(QRCodeSVG, {
    value: "https://example.test/", marginSize: 4, size: 210,
  }));
  const fixture = await context.newPage();
  await fixture.setContent(urlSymbol);
  const invalid = await fixture.locator("svg").screenshot();
  await fixture.close();
  await tab.keyboard.press("Escape");
  await b.bringToFront();
  await b.evaluate(() => {
    navigator.share = async data => { window.shared = data; };
    navigator.canShare = () => true;
  });
  await click(b, "Share ID");
  assert.ok(await b.evaluate(id => Object.keys(window.shared).length === 1 && window.shared.text.includes(id), current));
  await b.evaluate(() => { navigator.share = async () => { throw new DOMException("Cancelled", "AbortError"); }; });
  await click(b, "Share ID");
  assert.equal(await b.locator(".cn-code [role=status]").count(), 0);
  await b.evaluate(() => { navigator.share = undefined; });
  await click(b, "Share ID");
  await text(b, "Sharing unavailable. ID copied.").waitFor();
  assert.ok(await b.evaluate(async id => await navigator.clipboard.readText() === id, current));
  await b.keyboard.press("Escape");
  console.log("Owner rotation, preferences, sharing and cancellation passed");

  await a.bringToFront();
  await click(a, "Connections");
  await click(a, "Add a connection");
  await capture(a, "add", dialog(a));
  const image = dialog(a).locator('input[type=file]');
  const input = a.locator("#veyra-code");
  const upload = buffer => image.setInputFiles({ name: "test.png", mimeType: "image/png", buffer });
  await upload(Buffer.alloc(8 * 1024 * 1024 + 1));
  await a.getByText(/up to 8 MB/).waitFor();
  await upload(Buffer.from("not a valid image"));
  await a.getByText(/single QR code/).waitFor();
  await upload(invalid);
  await a.getByText(/single QR code/).waitFor();
  assert.equal(await input.inputValue(), "");
  await upload(png);
  await a.getByText(/ID filled in/).waitFor();
  assert.ok(await input.inputValue() === current);
  assert.equal(await Relationship.countDocuments(), 0);
  await input.fill("");
  await a.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => { throw new DOMException("Denied", "NotAllowedError"); };
  });
  await click(a, "Scan QR code");
  await a.getByText(/permission denied/).waitFor();
  await a.evaluate(async data => {
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 480;
    const img = new Image();
    img.src = "data:image/png;base64," + data;
    await img.decode();
    const ctx = canvas.getContext("2d");
    ctx.imageSmoothingEnabled = false;
    const draw = () => ctx.drawImage(img, 0, 0, 480, 480);
    navigator.mediaDevices.getUserMedia = async () => {
      const stream = canvas.captureStream(10);
      window.track = stream.getVideoTracks()[0];
      requestAnimationFrame(draw);
      return stream;
    };
  }, png.toString("base64"));
  await click(a, "Scan QR code");
  await a.waitForFunction(() => window.track?.readyState === "ended");
  assert.ok(await input.inputValue() === current);
  assert.equal(await Relationship.countDocuments(), 0);
  console.log("QR import, simulated camera and explicit consent passed");
  await click(a, "Send connection request");
  await dialog(a).waitFor({ state: "hidden" });
  await text(b, "New connection request").waitFor();
  await badge(tab).waitFor();
  assert.equal(await badge(b).textContent(), "1");
  assert.equal(await badge(c).count(), 0);
  await capture(b, "notice");
  const duplicate = await fetch(api + "/api/connections/requests", {
    method: "POST", headers: { authorization: "Bearer a", "content-type": "application/json" },
    body: JSON.stringify({ veyraId: current }),
  });
  assert.equal(duplicate.status, 200);
  assert.equal(await b.locator(".cn-toast").count(), 1);
  await click(b, "View requests");
  await text(b, "Avery").waitFor();
  await capture(b, "incoming", b.locator(".workspace-sidebar"));
  await click(b, "Accept");
  await badge(tab).waitFor({ state: "detached" });
  await a.locator(".cn-peer .workspace-contact").click();
  await composer(a).fill("Hello Sam");
  await composer(a).press("Enter");
  await text(a, "Hello Sam").waitFor();
  await composer(a).fill("Keep this draft");
  await click(b, "Connected");
  await click(b, "Actions for Avery");
  await b.getByRole("menuitem", { name: "Remove connection" }).click();
  await click(b, "Remove");
  const restricted = text(a, "A connection is required to continue chatting.");
  await restricted.waitFor();
  assert.equal(await composer(a).count(), 0);
  await text(a, "Hello Sam").waitFor();
  await click(a, "Add a connection");
  await input.fill(current);
  await click(a, "Send connection request");
  await click(b, "Incoming");
  await click(b, "Accept");
  await composer(a).waitFor();
  assert.equal(await composer(a).inputValue(), "Keep this draft");
  assert.equal(await Message.countDocuments(), 1);
  await click(b, "Connected");
  await click(b, "Actions for Avery");
  await b.getByRole("menuitem", { name: "Block user" }).click();
  await click(b, "Block");
  await restricted.waitFor();
  assert.equal(await composer(a).count(), 0);
  assert.equal(await badge(c).count(), 0);
  await click(b, "My Veyra ID");
  await click(b, "Blocked connections");
  await click(b, "Unblock");
  await dialog(b).getByRole("button", { name: "Unblock", exact: true }).click();
  await text(b, "No blocked connections.").waitFor();
  await b.keyboard.press("Escape");
  assert.equal(await composer(a).count(), 0);
  console.log("Idle badge, acceptance, removal, draft, reapproval and block passed");

  async function submit(page, value) {
    await click(page, "Add a connection");
    await page.locator("#veyra-code").fill(value);
    await click(page, "Send connection request");
    await dialog(page).waitFor({ state: "hidden" });
    await click(page, "Sent");
    await text(page, "Pending").waitFor();
  }
  await click(c, "Connections");
  await submit(c, current);
  await badge(tab).waitFor();
  await click(c, "Cancel request");
  await badge(tab).waitFor({ state: "detached" });
  await click(a, "My Veyra ID");
  const aCode = await code(a).textContent();
  await a.keyboard.press("Escape");
  await a.evaluate(async () => (await import("/src/store/useAuthStore.js")).useAuthStore.getState().socket.disconnect());
  await text(a, "Reconnecting…").waitFor();
  await submit(c, aCode);
  await a.evaluate(async () => (await import("/src/store/useAuthStore.js")).useAuthStore.getState().socket.connect());
  await badge(a).waitFor();
  assert.equal(await a.locator(".cn-toast").count(), 0);
  await a.locator(".cn-tabs button").nth(1).click();
  await click(a, "Decline");
  await text(c, "No pending requests.").waitFor();
  await click(tab, "My Veyra ID");
  await code(tab).waitFor();
  await tab.evaluate(() => {
    window.testAccount = "c";
    window.dispatchEvent(new Event("test-account"));
  });
  await text(tab, "Riley").waitFor();
  await tab.waitForFunction(async () => {
    const { useChatStore } = await import("/src/store/useChatStore.js");
    const state = useChatStore.getState();
    return state.incoming.ready && !state.permissionsPending && !state.offline;
  });
  assert.equal(await code(tab).count(), 0);
  assert.ok(await tab.evaluate(() => !JSON.stringify(localStorage).includes("VY-")));
  assert.deepEqual(errors, []);
  console.log("Unblock, cancel, missed request, silent reconnect, decline and account reset passed");
});
