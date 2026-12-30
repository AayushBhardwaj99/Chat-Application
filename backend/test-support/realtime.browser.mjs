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

const { chromium, firefox, webkit } = createRequire(import.meta.url)(
  process.env.VEYRA_MATRIX === "1" ? "playwright-core" : "playwright"
);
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

const channel = process.env.VEYRA_BROWSER === "msedge" ? "msedge" : "chrome";
// Includes cold compiler startup, four tabs, QR conversions and 38 appearance choices.
test("isolated Vaelith connections in " + (process.env.VEYRA_MATRIX === "1" ? "browser matrix" : channel), { timeout: 360000 }, async t => {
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
  const { chatMedia } = await import("../src/lib/imagekit.js");
  t.mock.method(chatMedia, "upload", async (_file, ext) => ({
    url: "https://ik.imagekit.io/test/fixture." + ext, fileId: "fixture",
  }));
  t.mock.method(chatMedia, "discard", async () => {});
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
  if (process.env.VEYRA_MATRIX === "1") {
    for (const [engine, options] of [[chromium,{channel:"msedge"}],
      [firefox,{executablePath:process.env.VEYRA_FIREFOX}],
      [webkit,{executablePath:process.env.VEYRA_WEBKIT}]]) {
      await t.test(options.channel ?? engine.name(), async () => {
        const client = await engine.launch({ ...options, headless:true });
        try {
          console.log(options.channel ?? engine.name(),client.version());
          const page = await client.newPage({viewport:{width:320,height:640}, reducedMotion:"reduce"});
          await page.route("**/*", route => [origin,api].includes(new URL(route.request().url()).origin)
            ? route.continue() : route.abort());
          await page.addInitScript(() => { window.testAccount = "a"; });
          await page.goto(origin,{timeout:60000});
          const trigger = page.getByRole("button",{name:"My Vaelith ID",exact:true}).first();
          await trigger.focus();
          await page.keyboard.press("Enter");
          await page.locator(".cn-code > svg").waitFor();
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
          await page.keyboard.press("Escape");
          await page.getByRole("dialog").waitFor({state:"hidden"});
          await page.waitForFunction(() => document.activeElement?.getAttribute("aria-label") === "My Vaelith ID" ||
            document.activeElement?.textContent.trim() === "My Vaelith ID", null, { timeout:3000 });
          await page.setViewportSize({width:1366,height:768});
          await page.getByRole("button",{name:"Connections",exact:true}).click();
          await page.getByRole("button",{name:"Add a connection",exact:true}).first().click();
          await page.locator("#veyra-code").waitFor();
          assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth));
        } finally {
          await client.close();
        }
      });
    }
    return;
  }
  const browser = await chromium.launch({ channel, headless: true });
  console.log(channel, browser.version());
  resources.after(() => browser.close());
  async function isolatedContext() {
    const profile = await browser.newContext({ viewport: { width: 1280, height: 800 },
      permissions: ["clipboard-read", "clipboard-write"], colorScheme: "dark", reducedMotion: "reduce" });
    await profile.route("**/*", route => {
      const url = new URL(route.request().url());
      return [origin, api].includes(url.origin) ? route.continue() : route.abort();
    });
    return profile;
  }
  const context = await isolatedContext();
  const errors = [];
  async function open(actor) {
    const profile = actor === "b" ? context : await isolatedContext();
    const page = await profile.newPage();
    page.setDefaultTimeout(10000);
    page.on("pageerror", error => errors.push(error.name));
    await page.addInitScript(value => { window.testAccount = value; }, actor);
    // Cold Vite transforms can take longer than an individual UI interaction.
    await page.goto(origin, { timeout: 60000 });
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
  await click(b, "My Vaelith ID");
  await click(tab, "My Vaelith ID");
  const previous = await code(tab).textContent();
  await click(b, "Regenerate Vaelith ID");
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
  await b.evaluate(() => { navigator.share = async () => { throw Error(); }; });
  await click(b, "Share ID");
  await b.getByText(/copy it manually/).waitFor();
  await b.evaluate(() => { navigator.clipboard.writeText = async () => { throw Error(); }; });
  await click(b, "Copy ID");
  await b.getByText(/copy it manually/).waitFor();
  for (const [width,height] of [[320,640],[390,844],[768,1024],[1366,768],[1440,900],[1920,1080]]) {
    await b.setViewportSize({width,height});
    await b.keyboard.press("Tab");
    assert.ok(await dialog(b).evaluate(el => el.contains(document.activeElement) &&
      document.documentElement.scrollWidth <= innerWidth && el.scrollWidth <= el.clientWidth + 1 &&
      el.getBoundingClientRect().height <= innerHeight + 1), "identity dialog at " + width);
  }
  await b.setViewportSize({width:1280,height:800});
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
  const large = Buffer.from(png);
  large.writeUInt32BE(1000000,16);
  await a.evaluate(() => {
    const create = window.createImageBitmap;
    window.bitmaps = 0;
    window.createImageBitmap = (...args) => { window.bitmaps++; return create(...args); };
  });
  await upload(large);
  await a.getByText(/24 megapixels/).waitFor();
  assert.equal(await a.evaluate(() => window.bitmaps), 0);
  const variants = await a.evaluate(async data => {
    const img = new Image();
    img.src = "data:image/png;base64," + data;
    await img.decode();
    const canvas = document.createElement("canvas");
    canvas.width = canvas.height = 240;
    const ctx = canvas.getContext("2d");
    ctx.translate(240, 0);
    ctx.rotate(Math.PI/2);
    ctx.drawImage(img,0,0,240,240);
    const encode = type => canvas.toDataURL(type).split(",")[1];
    const jpeg = encode("image/jpeg"), webp = encode("image/webp");
    ctx.filter = "blur(18px)";
    ctx.drawImage(img,0,0,240,240);
    const blurred = encode("image/png");
    canvas.width = 480;
    for (const x of [0,240]) ctx.drawImage(img,x,0,240,240);
    return {jpeg,webp,blurred,double:encode("image/png")};
  }, png.toString("base64"));
  for (const ext of ["jpeg","webp"]) {
    const start = performance.now();
    await image.setInputFiles({name:"test."+ext, mimeType:"image/"+ext, buffer:Buffer.from(variants[ext],"base64")});
    await a.getByText(/ID filled in/).waitFor();
    assert.ok(await input.inputValue() === current);
    console.log(ext, "import ms", Math.round(performance.now()-start));
    await input.fill("");
  }
  for (const kind of ["blurred","double"]) {
    await upload(Buffer.from(variants[kind],"base64"));
    await a.getByText(/No QR code found|single QR code/).waitFor();
    assert.ok(await input.inputValue() === "");
  }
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
  await a.evaluate(() => { navigator.mediaDevices.getUserMedia = undefined; });
  await click(a, "Scan QR code");
  await a.getByText(/Camera unavailable/).waitFor();
  await a.evaluate(() => {
    navigator.mediaDevices.getUserMedia = () => new Promise(resolve => {
      window.grant = () => {
        const stream = document.createElement("canvas").captureStream();
        window.lateTrack = stream.getVideoTracks()[0];
        resolve(stream);
      };
    });
  });
  await click(a, "Scan QR code");
  await a.waitForFunction(() => !!window.grant);
  await click(a, "Stop camera");
  await a.evaluate(() => window.grant());
  await a.waitForFunction(() => window.lateTrack.readyState === "ended");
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
  await a.setViewportSize({width:390,height:844});
  await click(a, "Back to chats");
  await a.locator(".cn-peer .workspace-contact").click();
  await composer(a).waitFor();
  await a.setViewportSize({width:1280,height:800});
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
  const videoStatus = await a.evaluate(async api => {
    const canvas = document.createElement("canvas");
    const stream = canvas.captureStream(10);
    const recorder = new MediaRecorder(stream,{mimeType:"video/webm"});
    const clip = new Promise(resolve => { recorder.ondataavailable = event => resolve(event.data); });
    recorder.start();
    canvas.getContext("2d").fillRect(0,0,100,100);
    await new Promise(resolve => setTimeout(resolve,300));
    recorder.stop();
    const blob = await clip;
    stream.getTracks().forEach(track => track.stop());
    const media = new FormData();
    media.append("media",blob,"clip.webm");
    const {useChatStore} = await import("/src/store/useChatStore.js");
    const peer = useChatStore.getState().activeConversationId;
    const response = await fetch(api+"/api/messages/send/"+peer,{method:"POST",body:media,headers:{authorization:"Bearer a"}});
    return response.status;
  },api);
  assert.equal(videoStatus,201);
  assert.equal(await Message.countDocuments({video:{$exists:true}}),1);
  await click(b, "Connected");
  await click(b, "Actions for Avery");
  await b.getByRole("menuitem", { name: "Block user" }).click();
  await click(b, "Block");
  await restricted.waitFor();
  assert.equal(await composer(a).count(), 0);
  assert.equal(await badge(c).count(), 0);
  await click(b, "My Vaelith ID");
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
  await click(a, "My Vaelith ID");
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
  await click(tab, "My Vaelith ID");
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
  await click(c, "Appearance Studio");
  console.log("Testing Appearance Studio");
  async function selectAll(selector, expected) {
    const buttons = c.locator(selector);
    await buttons.first().waitFor();
    assert.equal(await buttons.count(), expected);
    for (const item of await buttons.all()) {
      await item.click();
      assert.equal(await item.getAttribute("aria-pressed"), "true");
    }
  }
  for (const mode of ["Light","Dark"]) {
    await click(c, mode);
    await selectAll(".studio-swatches button",13);
  }
  await selectAll('[aria-label="Conversation wallpaper"] button',3);
  await click(c, "Backdrops");
  await selectAll(".studio-thumb",9);
  for (const range of await c.locator('.appearance-studio input[type=range]').all()) await range.press("End");
  await c.waitForFunction(() => Object.keys(localStorage).some(key => key.startsWith("backdrop-blur:") && localStorage[key] === "20"));
  await click(c, "Reset appearance");
  await click(c, "Done");
  await dialog(c).waitFor({state:"hidden"});
  await click(c,"Add a connection");
  await c.locator("#veyra-code").fill(current);
  const minContrast = await c.evaluate(async () => {
    const { HERO_UI_THEME_PRESETS } = await import("/src/data/herouiThemePresets.js");
    const ctx = document.createElement("canvas").getContext("2d",{willReadFrequently:true});
    function luminance(color) {
      ctx.fillStyle = color;
      ctx.fillRect(0,0,1,1);
      const [r,g,b] = Array.from(ctx.getImageData(0,0,1,1).data, v => {
        const n = v/255;
        return n <= 0.04045 ? n/12.92 : ((n+0.055)/1.055)**2.4;
      });
      return .2126*r + .7152*g + .0722*b;
    }
    const values = [];
    for (const theme of ["light","dark"]) {
      document.documentElement.dataset.theme = theme;
      document.documentElement.classList.toggle("dark",theme === "dark");
      for (const {id} of HERO_UI_THEME_PRESETS) {
        document.documentElement.dataset.themePreset = id;
        const style = getComputedStyle(document.querySelector(".cn-dialog .cn-button.primary"));
        values.push((luminance(style.color)+.05)/(luminance(style.backgroundColor)+.05));
      }
    }
    return Math.min(...values);
  });
  console.log("Minimum primary contrast", minContrast);
  assert.ok(minContrast >= 4.5);
  await c.keyboard.press("Escape");
  await click(tab, "Connections");
  await click(tab, "Add a connection");
  await tab.evaluate(() => {
    navigator.mediaDevices.getUserMedia = async () => {
      const stream = document.createElement("canvas").captureStream();
      window.openTrack = stream.getVideoTracks()[0];
      return stream;
    };
  });
  await click(tab,"Scan QR code");
  await tab.waitForFunction(() => window.openTrack?.readyState === "live");
  await tab.evaluate(() => {
    window.testAccount = "b";
    window.dispatchEvent(new Event("test-account"));
  });
  await tab.waitForFunction(() => window.openTrack.readyState === "ended");
  assert.equal(await tab.locator("video").count(),0);
  assert.deepEqual(errors, []);
  console.log("Unblock, cancel, missed request, silent reconnect, decline and account reset passed");
});
