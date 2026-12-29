import { readFile, readdir } from "node:fs/promises";
import { fileURLToPath } from "node:url";
import { join } from "node:path";

// Inspect the generated artifact without printing matched values or source lines.
const dist = fileURLToPath(new URL("../dist/", import.meta.url));
const files = (await readdir(dist, { recursive: true })).filter(name => /\.(?:html|m?js)$/.test(name));
const bundle = (await Promise.all(files.map(name => readFile(join(dist, name), "utf8")))).join("\n");
const failures = [];
if (!files.includes("index.html") || !files.some(name => name.endsWith(".js"))) failures.push("missing build");
if (/clerkFixture|window\.testAccount|local-fixture|test-account/.test(bundle)) failures.push("test fixture");
if (/https?:\/\/(?:localhost|127\.0\.0\.1|\[::1\]):\d+/.test(bundle)) failures.push("loopback URL");
if (/pk_test_/.test(bundle)) failures.push("Clerk test configuration");
if (!/pk_live_[A-Za-z0-9_-]{16,}/.test(bundle)) failures.push("missing live Clerk publishable key");
if (/(?:sk_live_|sk_test_|whsec_|private_)[A-Za-z0-9+/=_-]{20,}|mongodb(?:\+srv)?:\/\//.test(bundle)) {
  failures.push("possible server credential");
}
const origin = process.env.VITE_API_URL;
if (!origin || !/^https:\/\/[^/?#@\s]+\/?$/.test(origin) || !bundle.includes(origin.replace(/\/$/, ""))) {
  failures.push("approved HTTPS VITE_API_URL missing or unmatched");
}
if (failures.length) {
  console.error("Release blocked — " + failures.join(", "));
  process.exitCode = 1;
} else {
  console.log("Release bundle marker checks passed. Verify provider settings separately.");
}
