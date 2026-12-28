import express from "express";
import cors from "cors";

import "dotenv/config";

import mongoose from "mongoose";
import fs from "fs";
import path from "path";

import { clerkMiddleware } from "@clerk/express";

import { connectDb } from "./src/lib/db.js";
import job from "./src/lib/cron.js";

import clerkWebhook from "./src/webhooks/clerk.webhooks.js";
import authRoutes from "./src/routes/auth.route.js";
import messageRoutes from "./src/routes/message.route.js";
import connectionRoutes from "./src/routes/connection.route.js";
import { app, server, io } from "./src/lib/socket.js";

const PORT = process.env.PORT || 3002;
const FRONTEND_ORIGINS = (process.env.FRONTEND_URL || "http://localhost:5173")
  .split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

const publicDir = path.join(process.cwd(), "public");

// it's important that you don't parse the webhook event data, it should be in the raw format
app.use("/api/webhooks/clerk", express.raw({ type: "application/json" }), clerkWebhook);

app.disable("x-powered-by");
app.use((req, res, next) => {
  res.set({ "X-Content-Type-Options": "nosniff", "Referrer-Policy": "no-referrer", "Content-Security-Policy": "frame-ancestors 'none'" });
  if (req.path.startsWith("/api/")) res.set("Cache-Control", "no-store");
  next();
});
app.use(express.json({ limit: "96kb" }));
app.use(cors({ origin: FRONTEND_ORIGINS, credentials: true }));
let draining = false;

app.get("/health", (req, res) => {
  res.status(200).json({ ok: true });
});

app.get("/ready", (req, res) => {
  const ok = !draining && mongoose.connection.readyState === 1;
  res.set("Cache-Control", "no-store").status(ok ? 200 : 503).json({ ok });
});
app.use(clerkMiddleware());
app.use("/api/auth", authRoutes);
app.use("/api/messages", messageRoutes);
app.use("/api/connections", connectionRoutes);

// if the public directory exists, serve the static files
// this is for the production build
if (fs.existsSync(publicDir)) {
  app.use(express.static(publicDir));

  app.get("/{*any}", (req, res, next) => {
    res.sendFile(path.join(publicDir, "index.html"), (err) => next(err));
  });
}

app.use((error, req, res, next) => {
  if (res.headersSent) return next(error);
  const status = error.code === "LIMIT_FILE_SIZE" ? 413 : error.name === "MulterError" ? 400 : error.status || 500;
  res.status(status).json({ message: status >= 500 ? "Internal server error" : "Invalid request" });
});

mongoose.connection.on("disconnected", () => console.warn(JSON.stringify({ event: "database_disconnected" })));
mongoose.connection.on("connected", () => console.info(JSON.stringify({ event: "database_connected" })));
await connectDb();
server.listen(PORT, () => {
  console.info(JSON.stringify({ event: "listening", port: PORT }));
  if (process.env.NODE_ENV === "production") job.start();
});

async function shutdown() {
  if (draining) return;
  draining = true;
  job.stop();
  const deadline = setTimeout(() => process.exit(1), 10000);
  deadline.unref();
  try {
    await new Promise(resolve => io.close(resolve));
    await mongoose.disconnect();
  } finally {
    clearTimeout(deadline);
  }
}
process.once("SIGTERM", shutdown);
process.once("SIGINT", shutdown);
